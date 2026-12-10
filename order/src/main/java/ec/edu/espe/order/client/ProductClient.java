package ec.edu.espe.order.client;

import com.fasterxml.jackson.annotation.JsonProperty;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.util.List;
import java.util.Map;
import java.util.UUID;

@Component
public class ProductClient {

    private final RestClient client;

    public ProductClient(@Value("${app.product-service-url}") String baseUrl) {
        this.client = Downstream.restClient(baseUrl);
    }

    public CatalogProduct find(UUID productId) {
        CatalogProduct product = Downstream.get(client, "productos", CatalogProduct.class,
                "El producto " + productId + " no existe en el catálogo", "/api/v1/products/{id}", productId);
        if (product.sku() == null || product.nombre() == null
                || product.precioVenta() == null || product.stock() == null) {
            throw Downstream.invalidResponse("productos");
        }
        return product;
    }

    /** Suma cada delta al stock, todos o ninguno. Requiere un token de ADMIN u OPERADOR. */
    public void adjustStock(Map<UUID, Integer> deltas) {
        List<StockAdjustment> items = deltas.entrySet().stream()
                .map(entry -> new StockAdjustment(entry.getKey(), entry.getValue()))
                .toList();
        Downstream.post(client, "productos", new StockAdjustRequest(items), "/api/v1/products/stock/adjust");
    }

    record StockAdjustment(@JsonProperty("product_id") UUID productId, int delta) {
    }

    record StockAdjustRequest(List<StockAdjustment> items) {
    }
}
