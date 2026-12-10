package ec.edu.espe.order.client;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

import java.math.BigDecimal;
import java.util.UUID;

/** Campos del producto que Pedidos necesita del catálogo. */
@JsonIgnoreProperties(ignoreUnknown = true)
public record CatalogProduct(
        UUID id,
        String sku,
        String nombre,
        @JsonProperty("precio_venta") BigDecimal precioVenta,
        Integer stock,
        Boolean estado) {
}
