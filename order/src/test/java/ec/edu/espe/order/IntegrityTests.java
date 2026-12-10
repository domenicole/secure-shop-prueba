package ec.edu.espe.order;

import ec.edu.espe.order.client.CatalogProduct;
import ec.edu.espe.order.client.ProductClient;
import ec.edu.espe.order.client.UserClient;
import ec.edu.espe.order.entity.Order;
import ec.edu.espe.order.exception.BussinessException;
import ec.edu.espe.order.repository.OrderRepository;
import ec.edu.espe.order.security.AuthenticatedUser;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

import java.math.BigDecimal;
import java.util.Collections;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Integridad de las órdenes: validación en el backend, restricciones de la BD y
 * reversión de transacciones. Cada prueba revisa el estado final de la BD.
 */
@SpringBootTest
@AutoConfigureMockMvc
class IntegrityTests {

    private static final String ORDERS = "/api/v1/orders";

    @Autowired
    private MockMvc mvc;

    @Autowired
    private JdbcTemplate jdbc;

    @PersistenceContext
    private EntityManager entityManager;

    @MockitoSpyBean
    private OrderRepository repository;

    @MockitoBean
    private UserClient userClient;

    @MockitoBean
    private ProductClient productClient;

    private final AuthenticatedUser owner =
            new AuthenticatedUser(UUID.randomUUID(), "cliente", "cliente@example.com", List.of("CLIENTE"));
    private final UUID laptop = UUID.randomUUID();
    private final UUID mouse = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        when(userClient.authenticate()).thenReturn(owner);
        when(productClient.find(laptop)).thenReturn(
                new CatalogProduct(laptop, "PROD-001", "Laptop", new BigDecimal("1200.00"), 10, true));
        when(productClient.find(mouse)).thenReturn(
                new CatalogProduct(mouse, "PROD-002", "Mouse", new BigDecimal("25.90"), 50, true));
    }

    @Test
    void validOrderIsSavedWithItsItems() throws Exception {
        Counts before = counts();

        submit(order(item(laptop, "PROD-001", "1200.00", 1), item(mouse, "PROD-002", "25.90", 2)))
                .andExpect(status().isCreated());

        assertThat(counts()).isEqualTo(before.plus(1, 2));
    }

    @Test
    void invalidDataIsRejectedAndNothingIsSaved() throws Exception {
        Counts before = counts();

        submit(order(item(laptop, "PROD-001", "1200.00", 0))).andExpect(status().isBadRequest());
        submit(order(item(laptop, "PROD-001", "1200.00", -3))).andExpect(status().isBadRequest());
        submit(order()).andExpect(status().isBadRequest());
        submit(order(item(laptop, "PROD-001", "-1.00", 1))).andExpect(status().isBadRequest());
        submit("{\"items\":[" + item(laptop, "PROD-001", "1200.00", 1) + "]}").andExpect(status().isBadRequest());

        assertThat(counts()).isEqualTo(before);
    }

    @Test
    void databaseRejectsNonPositiveQuantity() {
        Counts before = counts();
        String orderId = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO orders (id, user_id, order_status, total, version, created_at, updated_at) "
                + "VALUES (?, ?, 'PENDING', 0, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)", orderId, owner.userId().toString());

        try {
            // INSERT directo, sin pasar por el backend: solo la restricción CHECK lo detiene.
            assertThatThrownBy(() -> jdbc.update("INSERT INTO order_items "
                            + "(id, order_id, product_id, product_name, product_sku, unit_price, quantity, subtotal) "
                            + "VALUES (?, ?, ?, 'Laptop', 'PROD-001', 1200.00, 0, 0)",
                    UUID.randomUUID().toString(), orderId, laptop.toString()))
                    .isInstanceOf(DataIntegrityViolationException.class)
                    .satisfies(e -> assertThat(e.getMessage()).containsIgnoringCase("chk_items_quantity"));
        } finally {
            jdbc.update("DELETE FROM orders WHERE id = ?", orderId);
        }

        assertThat(counts()).isEqualTo(before);
    }

    @Test
    void createRollsBackWhenSecondItemFails() throws Exception {
        UUID missing = UUID.randomUUID();
        when(productClient.find(missing)).thenThrow(new BussinessException(HttpStatus.UNPROCESSABLE_ENTITY,
                "El producto " + missing + " no existe en el catálogo"));
        Counts before = counts();

        submit(order(item(laptop, "PROD-001", "1200.00", 1), item(missing, "PROD-404", "10.00", 1)))
                .andExpect(status().is(422));

        assertThat(counts()).isEqualTo(before);
    }

    @Test
    void createRollsBackWhenDatabaseFailsAfterInsert() throws Exception {
        // La orden y sus ítems llegan a escribirse en la BD y luego falla la transacción.
        long[] insideTransaction = new long[1];
        doAnswer(invocation -> {
            Order order = invocation.getArgument(0);
            entityManager.persist(order);
            entityManager.flush();
            insideTransaction[0] = counts().items();
            throw new DataIntegrityViolationException("fallo forzado después del INSERT de " + order.getId());
        }).when(repository).save(any());
        Counts before = counts();

        submit(order(item(laptop, "PROD-001", "1200.00", 1), item(mouse, "PROD-002", "25.90", 2)))
                .andExpect(status().isConflict());

        assertThat(insideTransaction[0]).isEqualTo(before.items() + 2);
        assertThat(counts()).isEqualTo(before);
    }

    @Test
    void productServiceDownReturns503AndSavesNothing() throws Exception {
        when(productClient.find(any())).thenThrow(new BussinessException(HttpStatus.SERVICE_UNAVAILABLE,
                "El servicio de productos no está disponible"));
        Counts before = counts();

        submit(order(item(laptop, "PROD-001", "1200.00", 1))).andExpect(status().isServiceUnavailable());

        assertThat(counts()).isEqualTo(before);
    }

    @Test
    void oversizedOrderIsRejected() throws Exception {
        Counts before = counts();

        submit(order(Collections.nCopies(101, item(laptop, "PROD-001", "1200.00", 1)).toArray(String[]::new)))
                .andExpect(status().isBadRequest());
        submit(order(item(laptop, "PROD-001", "1200.00", 101))).andExpect(status().isBadRequest());
        submit("{\"userId\":\"" + owner.userId() + "\",\"observations\":\"" + "x".repeat(501) + "\",\"items\":["
                + item(laptop, "PROD-001", "1200.00", 1) + "]}").andExpect(status().isBadRequest());

        assertThat(counts()).isEqualTo(before);
    }

    private ResultActions submit(String body) throws Exception {
        return mvc.perform(MockMvcRequestBuilders.post(ORDERS)
                .header("Authorization", "Bearer token")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    private String order(String... items) {
        return "{\"userId\":\"" + owner.userId() + "\",\"items\":[" + String.join(",", items) + "]}";
    }

    private static String item(UUID productId, String sku, String price, int quantity) {
        return "{\"productId\":\"" + productId + "\",\"productSku\":\"" + sku
                + "\",\"productName\":\"x\",\"unitPrice\":" + price + ",\"quantity\":" + quantity + "}";
    }

    private Counts counts() {
        return new Counts(jdbc.queryForObject("SELECT COUNT(*) FROM orders", Long.class),
                jdbc.queryForObject("SELECT COUNT(*) FROM order_items", Long.class));
    }

    private record Counts(long orders, long items) {
        Counts plus(long newOrders, long newItems) {
            return new Counts(orders + newOrders, items + newItems);
        }
    }
}
