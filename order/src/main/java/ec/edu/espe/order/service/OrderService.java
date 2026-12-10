package ec.edu.espe.order.service;

import ec.edu.espe.order.dto.*;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;

import java.util.UUID;

public interface OrderService {
    OrderResponse create(CreateOrderRequest request);
    Page<OrderResponse> findAll(Pageable pageable);
    Page<OrderResponse> findByUser(UUID userId, Pageable pageable);
    OrderResponse findById(UUID id);
    OrderResponse replace(UUID id, ReplaceOrderRequest request);
    OrderResponse changeStatus(UUID id, UpdateOrderStatusRequest request);
    OrderResponse addItem(UUID orderId, CreateOrderItemRequest request);
    OrderResponse changeItemQuantity(UUID orderId, UUID itemId, UpdateItemQuantityRequest request);
    OrderResponse removeItem(UUID orderId, UUID itemId);
    void softDelete(UUID id);
    //completar estudiantes :) x bonificación
}
