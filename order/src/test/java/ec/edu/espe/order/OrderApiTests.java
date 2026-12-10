package ec.edu.espe.order;

import com.jayway.jsonpath.JsonPath;
import ec.edu.espe.order.client.CatalogProduct;
import ec.edu.espe.order.client.ProductClient;
import ec.edu.espe.order.client.UserClient;
import ec.edu.espe.order.exception.BussinessException;
import ec.edu.espe.order.security.AuthenticatedUser;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class OrderApiTests {

    private static final String ORDERS = "/api/v1/orders";

    @Autowired
    private MockMvc mvc;

    @MockitoBean
    private UserClient userClient;

    @MockitoBean
    private ProductClient productClient;

    private final AuthenticatedUser owner = user("CLIENTE");
    private final AuthenticatedUser stranger = user("CLIENTE");
    private final AuthenticatedUser operator = user("OPERADOR");
    private final AuthenticatedUser admin = user("ADMIN");

    private final UUID laptop = UUID.randomUUID();
    private final UUID mouse = UUID.randomUUID();

    @BeforeEach
    void catalog() {
        when(productClient.find(laptop)).thenReturn(
                new CatalogProduct(laptop, "PROD-001", "Laptop", new BigDecimal("1200.00"), 10, true));
        when(productClient.find(mouse)).thenReturn(
                new CatalogProduct(mouse, "PROD-002", "Mouse", new BigDecimal("25.90"), 5, true));
    }

    @Test
    void healthIsPublicAndOrdersRequireToken() throws Exception {
        mvc.perform(get("/health")).andExpect(status().isOk());
        mvc.perform(get(ORDERS)).andExpect(status().isUnauthorized());
    }

    @Test
    void pricesComeFromTheCatalog() throws Exception {
        as(owner, post(ORDERS), order(owner, item(laptop, "PROD-001", "0.01", 1)))
                .andExpect(status().isConflict());
        as(owner, post(ORDERS), order(owner, item(mouse, "PROD-002", "25.90", 6)))
                .andExpect(status().isConflict());
    }

    @Test
    void itemsCanBeManagedWhilePending() throws Exception {
        String id = create(owner);
        String path = ORDERS + "/" + id;

        as(owner, post(path + "/items"), item(mouse, "PROD-002", "25.90", 2))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.total").value(1251.80))
                .andExpect(jsonPath("$.items[1].id").isNotEmpty())
                .andExpect(jsonPath("$.version").value(1));
        as(owner, post(path + "/items"), item(mouse, "PROD-002", "25.90", 1))
                .andExpect(status().isConflict());

        // Reemplazar conservando un producto no debe chocar con la restricción única
        String replaced = as(owner, put(path), "{\"observations\":\"nuevo\",\"items\":["
                + item(laptop, "PROD-001", "1200.00", 2) + "]}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(2400.00))
                .andExpect(jsonPath("$.items.length()").value(1))
                .andReturn().getResponse().getContentAsString();
        String itemId = JsonPath.read(replaced, "$.items[0].id");

        as(owner, patch(path + "/items/" + itemId), "{\"quantity\":3}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(3600.00));
        as(owner, delete(path + "/items/" + itemId), null).andExpect(status().isConflict());

        as(owner, post(path + "/items"), item(mouse, "PROD-002", "25.90", 1)).andExpect(status().isCreated());
        as(owner, delete(path + "/items/" + itemId), null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(25.90));
    }

    @Test
    void clientsOnlyReachTheirOwnOrders() throws Exception {
        String id = create(owner);

        as(stranger, get(ORDERS + "/" + id), null).andExpect(status().isNotFound());
        as(stranger, patch(ORDERS + "/" + id + "/status"), "{\"status\":\"CANCELLED\"}")
                .andExpect(status().isNotFound());
        as(stranger, get(ORDERS), null).andExpect(jsonPath("$.content.length()").value(0));
        as(stranger, get(ORDERS + "/user/" + owner.userId()), null).andExpect(status().isForbidden());
        as(stranger, post(ORDERS), order(owner, item(laptop, "PROD-001", "1200.00", 1)))
                .andExpect(status().isForbidden());

        as(owner, get(ORDERS + "/user/" + owner.userId()), null)
                .andExpect(jsonPath("$.content[0].id").value(id));
        as(operator, get(ORDERS + "/" + id), null).andExpect(status().isOk());
    }

    @Test
    void statusFollowsAllowedTransitions() throws Exception {
        String path = ORDERS + "/" + create(owner);

        as(owner, patch(path + "/status"), "{\"status\":\"CONFIRMED\"}").andExpect(status().isForbidden());
        as(operator, patch(path + "/status"), "{\"status\":\"COMPLETED\"}").andExpect(status().isConflict());
        as(operator, patch(path + "/status"), "{\"status\":\"CONFIRMED\"}")
                .andExpect(jsonPath("$.status").value("CONFIRMED"));
        as(owner, patch(path + "/status"), "{\"status\":\"CANCELLED\"}").andExpect(status().isConflict());
        as(owner, post(path + "/items"), item(mouse, "PROD-002", "25.90", 1)).andExpect(status().isConflict());
        as(admin, delete(path), null).andExpect(status().isConflict());
        as(operator, patch(path + "/status"), "{\"status\":\"COMPLETED\"}").andExpect(status().isOk());
    }

    @Test
    void confirmingDiscountsStockAndCancellingReturnsIt() throws Exception {
        String path = ORDERS + "/" + create(owner);

        as(operator, patch(path + "/status"), "{\"status\":\"CONFIRMED\"}").andExpect(status().isOk());
        verify(productClient).adjustStock(Map.of(laptop, -1));
        as(operator, patch(path + "/status"), "{\"status\":\"CANCELLED\"}").andExpect(status().isOk());
        verify(productClient).adjustStock(Map.of(laptop, 1));
    }

    @Test
    void cancellingAPendingOrderLeavesStockAlone() throws Exception {
        String path = ORDERS + "/" + create(owner);

        as(owner, patch(path + "/status"), "{\"status\":\"CANCELLED\"}").andExpect(status().isOk());
        verify(productClient, never()).adjustStock(any());
    }

    @Test
    void orderStaysPendingWhenStockCannotBeDiscounted() throws Exception {
        String path = ORDERS + "/" + create(owner);
        doThrow(new BussinessException(HttpStatus.CONFLICT, "Stock insuficiente"))
                .when(productClient).adjustStock(any());

        as(operator, patch(path + "/status"), "{\"status\":\"CONFIRMED\"}").andExpect(status().isConflict());
        as(operator, get(path), null).andExpect(jsonPath("$.status").value("PENDING"));
    }

    @Test
    void onlyAdminSoftDeletes() throws Exception {
        String path = ORDERS + "/" + create(owner);

        as(operator, delete(path), null).andExpect(status().isForbidden());
        as(admin, delete(path), null).andExpect(status().isNoContent());
        as(admin, get(path), null).andExpect(status().isNotFound());
    }

    private static AuthenticatedUser user(String role) {
        return new AuthenticatedUser(UUID.randomUUID(), role, role + "@example.com", List.of(role));
    }

    private String create(AuthenticatedUser user) throws Exception {
        String body = as(user, post(ORDERS), order(user, item(laptop, "PROD-001", "1200.00", 1)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return JsonPath.read(body, "$.id");
    }

    private ResultActions as(AuthenticatedUser user, MockHttpServletRequestBuilder request, String body)
            throws Exception {
        when(userClient.authenticate()).thenReturn(user);
        request.header("Authorization", "Bearer token");
        if (body != null) {
            request.contentType(MediaType.APPLICATION_JSON).content(body);
        }
        return mvc.perform(request);
    }

    private static String order(AuthenticatedUser user, String item) {
        return "{\"userId\":\"" + user.userId() + "\",\"items\":[" + item + "]}";
    }

    private static String item(UUID productId, String sku, String price, int quantity) {
        return "{\"productId\":\"" + productId + "\",\"productSku\":\"" + sku
                + "\",\"productName\":\"x\",\"unitPrice\":" + price + ",\"quantity\":" + quantity + "}";
    }
}
