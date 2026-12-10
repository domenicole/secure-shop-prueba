package ec.edu.espe.order.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Getter
@Setter
@NoArgsConstructor
public class UpdateItemQuantityRequest {
    @NotNull
    @Min(1)
    @Max(100)
    private Integer quantity;
}
