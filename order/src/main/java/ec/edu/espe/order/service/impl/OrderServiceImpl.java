package ec.edu.espe.order.service.impl;

import ec.edu.espe.order.dto.*;
import ec.edu.espe.order.entity.Order;
import ec.edu.espe.order.entity.OrderItem;
import ec.edu.espe.order.entity.OrderStatus;
import ec.edu.espe.order.exception.BussinessException;
import ec.edu.espe.order.repository.OrderRepository;
import ec.edu.espe.order.service.OrderService;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class OrderServiceImpl implements OrderService {

    private static final BigDecimal MAX_AMOUNT = new BigDecimal("999999999999.99");
    private final OrderRepository repository;

    @Override
    @Transactional
    public OrderResponse create(CreateOrderRequest request) {

        validateDistinctProducts(request.getItems());

        Order order = new Order();

        //validar el id del usuario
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
    public Page<OrderResponse> findByUser(UUID userId, Pageable pageable) {
        return null;
    }

    @Override
    public OrderResponse findById(UUID id) {
        return null;
    }

    @Override
    public OrderResponse replace(UUID id, ReplaceOrderRequest request) {
        return null;
    }

    @Override
    public OrderResponse changeStatus(UUID id, UpdateOrderStatusRequest request) {
        return null;
    }

    @Override
    public OrderResponse addItem(UUID orderId, CreateOrderItemRequest request) {
        return null;
    }

    @Override
    public OrderResponse changeItemQuantity(UUID orderId, UUID itemId, UpdateItemQuantityRequest request) {
        return null;
    }

    @Override
    public OrderResponse removeItem(UUID orderId, UUID itemId) {
        return null;
    }

    @Override
    public void softDelete(UUID id) {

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

    private OrderItem newItem(CreateOrderItemRequest input) {
        OrderItem item = new OrderItem();
        item.setProductId(input.getProductId());
        copyInputToItem(input, item);
        return item;
    }

    private void copyInputToItem(CreateOrderItemRequest input, OrderItem item) {
        item.setProductName(input.getProductName());
        item.setProductSku(input.getProductSku());
        item.setUnitPrice(input.getUnitPrice().setScale(2, RoundingMode.UNNECESSARY));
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
