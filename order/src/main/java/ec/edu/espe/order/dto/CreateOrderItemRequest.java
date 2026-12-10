package ec.edu.espe.order.dto;

import jakarta.validation.constraints.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.util.UUID;

@Setter
@Getter
@NoArgsConstructor
public class CreateOrderItemRequest {

    @NotNull
    private UUID productId;

    @NotBlank
    @Size(max = 50)
    private String productSku;

    @NotBlank
    @Size(max = 150)
    private String productName;

    @NotNull
    @DecimalMin("0.01")
    @Digits(integer = 12, fraction = 2)
    private BigDecimal unitPrice;

    @NotNull
    @Min(1)
    @Max(100)
    private Integer quantity;
}
