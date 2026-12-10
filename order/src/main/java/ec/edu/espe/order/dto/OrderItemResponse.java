package ec.edu.espe.order.dto;

import lombok.Builder;
import lombok.Getter;
import lombok.Setter;

import java.math.BigDecimal;
import java.util.UUID;

@Getter
@Builder
public class OrderItemResponse {
    private final UUID id;
    private final UUID productId;
    private final String productName;
    private final String productSku;
    private final BigDecimal unitPrice;
    private final Integer quantity;
    private final BigDecimal subtotal;
}
