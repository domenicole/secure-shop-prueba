package ec.edu.espe.order.controller;

import ec.edu.espe.order.audit.AuditLogger;
import ec.edu.espe.order.client.UserClient;
import ec.edu.espe.order.dto.*;
import ec.edu.espe.order.entity.OrderStatus;
import ec.edu.espe.order.exception.BussinessException;
import ec.edu.espe.order.security.AuthInterceptor;
import ec.edu.espe.order.security.AuthenticatedUser;
import ec.edu.espe.order.service.OrderService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.web.PageableDefault;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

/**
 * ADMIN y OPERADOR gestionan cualquier orden; el resto de usuarios solo las suyas.
 * Eliminar es exclusivo de ADMIN.
 */
@RestController
@RequestMapping("/api/v1/orders")
@RequiredArgsConstructor
public class OrderController {
    private final OrderService service;
    private final UserClient userClient;
    private final AuditLogger audit;

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public OrderResponse create(@RequestAttribute(AuthInterceptor.USER_ATTRIBUTE) AuthenticatedUser user,
                                @Valid @RequestBody CreateOrderRequest request) {
        if (!request.getUserId().equals(user.userId())) {
            if (!user.isStaff()) {
                throw new BussinessException(HttpStatus.FORBIDDEN, "Solo puede crear órdenes a su nombre");
            }
            userClient.requireActiveUser(request.getUserId());
        }
        OrderResponse order = service.create(request);
        audit.orderCreated(user, order);
        return order;
    }

    @GetMapping
    public Page<OrderResponse> findAll(@RequestAttribute(AuthInterceptor.USER_ATTRIBUTE) AuthenticatedUser user,
                                       @PageableDefault(size = 20, sort = "createdAt",
                                               direction = Sort.Direction.DESC) Pageable pageable) {
        return user.isStaff() ? service.findAll(pageable) : service.findByUser(user.userId(), pageable);
    }

    @GetMapping("/user/{userId}")
    public Page<OrderResponse> findByUser(@RequestAttribute(AuthInterceptor.USER_ATTRIBUTE) AuthenticatedUser user,
                                          @PathVariable UUID userId,
                                          @PageableDefault(size = 20, sort = "createdAt",
                                                  direction = Sort.Direction.DESC) Pageable pageable) {
        if (!user.isStaff() && !userId.equals(user.userId())) {
            throw new BussinessException(HttpStatus.FORBIDDEN, "Solo puede consultar sus propias órdenes");
        }
        return service.findByUser(userId, pageable);
    }

    @GetMapping("/{id}")
    public OrderResponse findById(@RequestAttribute(AuthInterceptor.USER_ATTRIBUTE) AuthenticatedUser user,
                                  @PathVariable UUID id) {
        return requireAccess(user, id);
    }

    @PutMapping("/{id}")
    public OrderResponse replace(@RequestAttribute(AuthInterceptor.USER_ATTRIBUTE) AuthenticatedUser user,
                                 @PathVariable UUID id,
                                 @Valid @RequestBody ReplaceOrderRequest request) {
        requireAccess(user, id);
        return service.replace(id, request);
    }

    @PatchMapping("/{id}/status")
    public OrderResponse changeStatus(@RequestAttribute(AuthInterceptor.USER_ATTRIBUTE) AuthenticatedUser user,
                                      @PathVariable UUID id,
                                      @Valid @RequestBody UpdateOrderStatusRequest request) {
        OrderStatus previous = requireAccess(user, id).getStatus();
        OrderResponse updated;
        if (user.isStaff()) {
            updated = service.changeStatus(id, request);
        } else if (request.getStatus() != OrderStatus.CANCELLED) {
            throw new BussinessException(HttpStatus.FORBIDDEN, "Solo puede cancelar sus órdenes");
        } else {
            updated = service.cancelPending(id);
        }
        audit.statusChanged(user, id, previous, updated.getStatus());
        return updated;
    }

    @PostMapping("/{id}/items")
    @ResponseStatus(HttpStatus.CREATED)
    public OrderResponse addItem(@RequestAttribute(AuthInterceptor.USER_ATTRIBUTE) AuthenticatedUser user,
                                 @PathVariable UUID id,
                                 @Valid @RequestBody CreateOrderItemRequest request) {
        requireAccess(user, id);
        return service.addItem(id, request);
    }

    @PatchMapping("/{id}/items/{itemId}")
    public OrderResponse changeItemQuantity(
            @RequestAttribute(AuthInterceptor.USER_ATTRIBUTE) AuthenticatedUser user,
            @PathVariable UUID id,
            @PathVariable UUID itemId,
            @Valid @RequestBody UpdateItemQuantityRequest request) {
        requireAccess(user, id);
        return service.changeItemQuantity(id, itemId, request);
    }

    @DeleteMapping("/{id}/items/{itemId}")
    public OrderResponse removeItem(@RequestAttribute(AuthInterceptor.USER_ATTRIBUTE) AuthenticatedUser user,
                                    @PathVariable UUID id,
                                    @PathVariable UUID itemId) {
        requireAccess(user, id);
        return service.removeItem(id, itemId);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void softDelete(@RequestAttribute(AuthInterceptor.USER_ATTRIBUTE) AuthenticatedUser user,
                           @PathVariable UUID id) {
        if (!user.isAdmin()) {
            throw new BussinessException(HttpStatus.FORBIDDEN, "Solo ADMIN puede eliminar órdenes");
        }
        service.softDelete(id);
        audit.orderDeleted(user, id);
    }

    /** Una orden ajena responde 404, igual que una inexistente, para no revelar que existe. */
    private OrderResponse requireAccess(AuthenticatedUser user, UUID id) {
        OrderResponse order = service.findById(id);
        if (!user.isStaff() && !order.getUserId().equals(user.userId())) {
            throw new BussinessException(HttpStatus.NOT_FOUND, "Orden no encontrada");
        }
        return order;
    }
}
