package ec.edu.espe.order.dto;

import ec.edu.espe.order.entity.OrderStatus;
import lombok.Builder;
import lombok.Getter;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Getter
@Builder
public class OrderResponse {
    private final UUID id;
    private final UUID userId;
    private final OrderStatus status;
    private final String observations;
    private final BigDecimal total;
    private final List<OrderItemResponse> items;
    private final Integer version;
    private final Instant createdAt;
    private final Instant updatedAt;
}
