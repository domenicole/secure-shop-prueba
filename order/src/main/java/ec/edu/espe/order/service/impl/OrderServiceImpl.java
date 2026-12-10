package ec.edu.espe.order.service.impl;

import ec.edu.espe.order.client.CatalogProduct;
import ec.edu.espe.order.client.ProductClient;
import ec.edu.espe.order.dto.*;
import ec.edu.espe.order.entity.Order;
import ec.edu.espe.order.entity.OrderItem;
import ec.edu.espe.order.entity.OrderStatus;
import ec.edu.espe.order.exception.BussinessException;
import ec.edu.espe.order.repository.OrderRepository;
import ec.edu.espe.order.service.OrderService;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class OrderServiceImpl implements OrderService {

    private static final BigDecimal MAX_AMOUNT = new BigDecimal("999999999999.99");
    private static final int MAX_ITEMS = 100;
    private static final Map<OrderStatus, Set<OrderStatus>> TRANSITIONS = Map.of(
            OrderStatus.PENDING, Set.of(OrderStatus.CONFIRMED, OrderStatus.CANCELLED),
            OrderStatus.CONFIRMED, Set.of(OrderStatus.COMPLETED, OrderStatus.CANCELLED),
            OrderStatus.COMPLETED, Set.of(),
            OrderStatus.CANCELLED, Set.of());

    private final OrderRepository repository;
    private final ProductClient productClient;

    @Override
    @Transactional
    public OrderResponse create(CreateOrderRequest request) {

        validateDistinctProducts(request.getItems());

        Order order = new Order();

        // El controlador ya validó que el usuario autenticado puede usar este userId
        order.setUserId(request.getUserId());
        order.setObservations(request.getObservations());

        for (CreateOrderItemRequest item : request.getItems()) {
            OrderItem orderItem = newItem(item);
            order.addItem(orderItem);
        }

        recalculate(order);

        Order savedOrder = repository.save(order);

        return toResponse(savedOrder);
    }

    @Override
    @Transactional(readOnly = true)
    public Page<OrderResponse> findAll(Pageable pageable) {
        return repository.findByDeletedAtIsNull(pageable).map(this::toResponse);
    }

    @Override
    @Transactional(readOnly = true)
    public Page<OrderResponse> findByUser(UUID userId, Pageable pageable) {
        return repository.findByUserIdAndDeletedAtIsNull(userId, pageable).map(this::toResponse);
    }

    @Override
    @Transactional(readOnly = true)
    public OrderResponse findById(UUID id) {
        return toResponse(requireOrder(id));
    }

    @Override
    @Transactional
    public OrderResponse replace(UUID id, ReplaceOrderRequest request) {
        Order order = requireOrder(id);
        requirePending(order);
        validateDistinctProducts(request.getItems());

        // Los productos que permanecen se actualizan en su misma fila: borrar e insertar
        // en la misma transacción violaría la restricción única (order_id, product_id).
        Map<UUID, OrderItem> current = order.getItems().stream()
                .collect(Collectors.toMap(OrderItem::getProductId, Function.identity()));
        Set<UUID> requested = request.getItems().stream()
                .map(CreateOrderItemRequest::getProductId)
                .collect(Collectors.toSet());

        new ArrayList<>(order.getItems()).stream()
                .filter(item -> !requested.contains(item.getProductId()))
                .forEach(order::removeItem);

        for (CreateOrderItemRequest input : request.getItems()) {
            OrderItem existing = current.get(input.getProductId());
            if (existing == null) {
                order.addItem(newItem(input));
            } else {
                copyInputToItem(input, existing);
            }
        }

        order.setObservations(request.getObservations());
        recalculate(order);
        return flushAndMap(order);
    }

    @Override
    @Transactional
    public OrderResponse changeStatus(UUID id, UpdateOrderStatusRequest request) {
        return transition(requireOrder(id), request.getStatus());
    }

    @Override
    @Transactional
    public OrderResponse cancelPending(UUID id) {
        Order order = requireOrder(id);
        requirePending(order);
        return transition(order, OrderStatus.CANCELLED);
    }

    @Override
    @Transactional
    public OrderResponse addItem(UUID orderId, CreateOrderItemRequest request) {
        Order order = requireOrder(orderId);
        requirePending(order);

        if (order.getItems().stream().anyMatch(i -> i.getProductId().equals(request.getProductId()))) {
            throw new BussinessException(HttpStatus.CONFLICT,
                    "El producto ya está en la orden; modifique la cantidad del ítem");
        }
        if (order.getItems().size() >= MAX_ITEMS) {
            throw new BussinessException(HttpStatus.CONFLICT,
                    "Una orden admite como máximo " + MAX_ITEMS + " ítems");
        }

        order.addItem(newItem(request));
        recalculate(order);
        return flushAndMap(order);
    }

    @Override
    @Transactional
    public OrderResponse changeItemQuantity(UUID orderId, UUID itemId, UpdateItemQuantityRequest request) {
        Order order = requireOrder(orderId);
        requirePending(order);
        OrderItem item = requireItem(order, itemId);

        // El precio pactado se conserva; solo se revisa el catálogo si se piden más unidades.
        if (request.getQuantity() > item.getQuantity()) {
            requireAvailable(item.getProductId(), request.getQuantity());
        }

        item.setQuantity(request.getQuantity());
        item.setSubtotal(calculateLine(item.getUnitPrice(), item.getQuantity()));
        recalculate(order);
        return flushAndMap(order);
    }

    @Override
    @Transactional
    public OrderResponse removeItem(UUID orderId, UUID itemId) {
        Order order = requireOrder(orderId);
        requirePending(order);
        OrderItem item = requireItem(order, itemId);

        if (order.getItems().size() == 1) {
            throw new BussinessException(HttpStatus.CONFLICT,
                    "La orden debe conservar al menos un ítem; cancélela en su lugar");
        }

        order.removeItem(item);
        recalculate(order);
        return flushAndMap(order);
    }

    @Override
    @Transactional
    public void softDelete(UUID id) {
        Order order = requireOrder(id);
        if (order.getStatus() == OrderStatus.CONFIRMED || order.getStatus() == OrderStatus.COMPLETED) {
            throw new BussinessException(HttpStatus.CONFLICT,
                    "Solo se pueden eliminar órdenes PENDING o CANCELLED");
        }
        order.setDeletedAt(Instant.now());
        order.touch();
    }


    //FUNCIONES AUXILIARES
    private Order requireOrder(UUID id) {
        return repository.findByIdAndDeletedAtIsNull(id)
                .orElseThrow(() -> new BussinessException(HttpStatus.NOT_FOUND, "Orden no encontrada"));
    }

    private OrderItem requireItem(Order order, UUID itemId) {
        return order.getItems().stream().filter(i -> itemId.equals(i.getId())).findFirst()
                .orElseThrow(() -> new BussinessException(HttpStatus.NOT_FOUND,
                        "El ítem no pertenece a la orden"));
    }

    private void requirePending(Order order) {
        if (order.getStatus() != OrderStatus.PENDING) {
            throw new BussinessException(HttpStatus.CONFLICT, "Solo se permiten cambios en órdenes PENDING");
        }
    }

    private void validateDistinctProducts(List<CreateOrderItemRequest> inputs) {
        Set<UUID> seen = new HashSet<>();
        for (CreateOrderItemRequest input : inputs) {
            if (!seen.add(input.getProductId())) {
                throw new BussinessException(HttpStatus.CONFLICT,
                        "No se puede repetir productId dentro de una orden; aumente quantity");
            }
        }
    }

    private OrderResponse transition(Order order, OrderStatus target) {
        if (!TRANSITIONS.get(order.getStatus()).contains(target)) {
            throw new BussinessException(HttpStatus.CONFLICT,
                    "No se puede pasar una orden de " + order.getStatus() + " a " + target);
        }
        OrderStatus previous = order.getStatus();
        order.setStatus(target);
        order.touch();
        // El flush va primero: bloquea la fila y detecta cambios simultáneos antes de tocar el stock.
        OrderResponse response = flushAndMap(order);

        // Si Productos rechaza el ajuste, la excepción revierte también el cambio de estado.
        if (target == OrderStatus.CONFIRMED) {
            productClient.adjustStock(stockDeltas(order, -1));
        } else if (previous == OrderStatus.CONFIRMED && target == OrderStatus.CANCELLED) {
            productClient.adjustStock(stockDeltas(order, 1));
        }
        return response;
    }

    private Map<UUID, Integer> stockDeltas(Order order, int sign) {
        return order.getItems().stream()
                .collect(Collectors.toMap(OrderItem::getProductId, item -> sign * item.getQuantity()));
    }

    /** Aplica los cambios antes de responder, para devolver la nueva versión y los id generados. */
    private OrderResponse flushAndMap(Order order) {
        repository.flush();
        return toResponse(order);
    }

    private CatalogProduct requireAvailable(UUID productId, int quantity) {
        CatalogProduct product = productClient.find(productId);
        if (!Boolean.TRUE.equals(product.estado())) {
            throw new BussinessException(HttpStatus.CONFLICT,
                    "El producto " + product.sku() + " no está disponible");
        }
        if (quantity > product.stock()) {
            throw new BussinessException(HttpStatus.CONFLICT,
                    "Stock insuficiente para " + product.sku() + ": disponible " + product.stock());
        }
        return product;
    }

    private OrderItem newItem(CreateOrderItemRequest input) {
        OrderItem item = new OrderItem();
        item.setProductId(input.getProductId());
        copyInputToItem(input, item);
        return item;
    }

    private void copyInputToItem(CreateOrderItemRequest input, OrderItem item) {
        // El catálogo manda: no se confía en el precio ni en el SKU que envía el cliente.
        CatalogProduct product = requireAvailable(input.getProductId(), input.getQuantity());
        if (!product.sku().equals(input.getProductSku())
                || product.precioVenta().compareTo(input.getUnitPrice()) != 0) {
            throw new BussinessException(HttpStatus.CONFLICT,
                    "El SKU o el precio no coinciden con el catálogo para el producto " + product.sku());
        }
        item.setProductName(product.nombre());
        item.setProductSku(product.sku());
        item.setUnitPrice(product.precioVenta().setScale(2, RoundingMode.UNNECESSARY));
        item.setQuantity(input.getQuantity());
        item.setSubtotal(calculateLine(item.getUnitPrice(), item.getQuantity()));
    }

    private BigDecimal calculateLine(BigDecimal price, int quantity) {
        BigDecimal subtotal = price.multiply(BigDecimal.valueOf(quantity)).setScale(2, RoundingMode.UNNECESSARY);
        checkAmount(subtotal);
        return subtotal;
    }

    private void recalculate(Order order) {
        BigDecimal total = order.getItems().stream()
                .map(OrderItem::getSubtotal)
                .reduce(BigDecimal.ZERO, BigDecimal::add)
                .setScale(2, RoundingMode.UNNECESSARY);
        checkAmount(total);
        order.setTotal(total);
        order.touch();
    }

    private void checkAmount(BigDecimal amount) {
        if (amount.compareTo(MAX_AMOUNT) > 0) {
            throw new BussinessException(HttpStatus.UNPROCESSABLE_ENTITY,
                    "El monto excede el máximo permitido DECIMAL(14,2)");
        }
    }

    //mapper
    private OrderResponse toResponse(Order order) {
        List<OrderItemResponse> items = order.getItems().stream()
                .map(i -> OrderItemResponse.builder()
                        .id(i.getId())
                        .productId(i.getProductId())
                        .productSku(i.getProductSku())
                        .productName(i.getProductName())
                        .unitPrice(i.getUnitPrice())
                        .quantity(i.getQuantity())
                        .subtotal(i.getSubtotal())
                        .build())
                .toList();
        return OrderResponse.builder()
                .id(order.getId())
                .userId(order.getUserId())
                .status(order.getStatus())
                .observations(order.getObservations())
                .total(order.getTotal())
                .version(order.getVersion())
                .createdAt(order.getCreatedAt())
                .updatedAt(order.getUpdatedAt())
                .items(items)
                .build();
    }

}
