package ec.edu.espe.order;

import com.jayway.jsonpath.JsonPath;
import ec.edu.espe.order.client.CatalogProduct;
import ec.edu.espe.order.client.ProductClient;
import ec.edu.espe.order.client.UserClient;
import ec.edu.espe.order.exception.BussinessException;
import ec.edu.espe.order.repository.OrderRepository;
import ec.edu.espe.order.security.AuthenticatedUser;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.matchesPattern;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ExtendWith(OutputCaptureExtension.class)
class SecurityControlsTests {

    private static final String ORDERS = "/api/v1/orders";
    private static final String UUID_PATTERN = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

    @Autowired
    private MockMvc mvc;

    @MockitoSpyBean
    private OrderRepository repository;

    @MockitoBean
    private UserClient userClient;

    @MockitoBean
    private ProductClient productClient;

    private final AuthenticatedUser owner =
            new AuthenticatedUser(UUID.randomUUID(), "cliente", "cliente@example.com", List.of("CLIENTE"));
    private final UUID laptop = UUID.randomUUID();

    @BeforeEach
    void catalog() {
        when(productClient.find(laptop)).thenReturn(
                new CatalogProduct(laptop, "PROD-001", "Laptop", new BigDecimal("1200.00"), 10, true));
        when(userClient.authenticate()).thenReturn(owner);
    }

    @Test
    void expiredTokenIsRejected() throws Exception {
        when(userClient.authenticate())
                .thenThrow(new BussinessException(HttpStatus.UNAUTHORIZED, "Token inválido o sesión expirada"));
        long before = repository.count();

        mvc.perform(authorized(post(ORDERS), "expired-token", newOrder()))
                .andExpect(status().isUnauthorized())
                .andExpect(header().string("WWW-Authenticate", "Bearer"));

        assertThat(repository.count()).isEqualTo(before);
    }

    @Test
    void auditLogRecordsActorAndRequestId(CapturedOutput output) throws Exception {
        String id = createOrder();

        mvc.perform(authorized(patch(ORDERS + "/" + id + "/status"), "token", "{\"status\":\"CANCELLED\"}")
                        .header("X-Request-Id", "req-audit-123"))
                .andExpect(status().isOk())
                .andExpect(header().string("X-Request-Id", "req-audit-123"));

        assertThat(output).contains("action=ORDER_STATUS_CHANGED orderId=" + id + " from=PENDING to=CANCELLED")
                .contains("actorId=" + owner.userId())
                .contains("requestId=req-audit-123");
    }

    @Test
    void auditLogNeverContainsToken(CapturedOutput output) throws Exception {
        String token = "eyJhbGciOiJIUzI1NiJ9.secret-payload.signature";

        mvc.perform(authorized(post(ORDERS), token, newOrder())).andExpect(status().isCreated());

        assertThat(output).contains("action=ORDER_CREATED")
                .doesNotContain(token)
                .doesNotContain("Bearer");
    }

    @Test
    void maliciousRequestIdIsReplaced(CapturedOutput output) throws Exception {
        String requestId = mvc.perform(authorized(post(ORDERS), "token", newOrder())
                        .header("X-Request-Id", "abc\r\nFAKE action=ORDER_DELETED"))
                .andExpect(status().isCreated())
                .andExpect(header().string("X-Request-Id", matchesPattern(UUID_PATTERN)))
                .andReturn().getResponse().getHeader("X-Request-Id");

        assertThat(output).contains("requestId=" + requestId)
                .doesNotContain("FAKE")
                .doesNotContain("action=ORDER_DELETED");
    }

    @Test
    void integrityErrorHidesDatabaseDetails() throws Exception {
        doThrow(new DataIntegrityViolationException(
                "could not execute statement [Duplicate entry for key 'uq_order_item'] [insert into order_items]; SQL [n/a]"))
                .when(repository).save(any());
        long before = repository.count();

        String body = mvc.perform(authorized(post(ORDERS), "token", newOrder()))
                .andExpect(status().isConflict())
                .andReturn().getResponse().getContentAsString();

        assertThat(body).doesNotContain("SQL").doesNotContain("uq_").doesNotContain("Exception")
                .doesNotContain("order_items");
        assertThat(repository.count()).isEqualTo(before);
    }

    private String createOrder() throws Exception {
        String body = mvc.perform(authorized(post(ORDERS), "token", newOrder()))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return JsonPath.read(body, "$.id");
    }

    private String newOrder() {
        return "{\"userId\":\"" + owner.userId() + "\",\"items\":[{\"productId\":\"" + laptop
                + "\",\"productSku\":\"PROD-001\",\"productName\":\"Laptop\",\"unitPrice\":1200.00,\"quantity\":1}]}";
    }

    private static MockHttpServletRequestBuilder authorized(MockHttpServletRequestBuilder request, String token,
                                                            String body) {
        return request.header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body);
    }
}
