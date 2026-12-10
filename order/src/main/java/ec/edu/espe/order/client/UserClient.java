package ec.edu.espe.order.client;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import ec.edu.espe.order.exception.BussinessException;
import ec.edu.espe.order.security.AuthenticatedUser;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.util.UUID;

@Component
public class UserClient {

    private final RestClient client;

    public UserClient(@Value("${app.user-service-url}") String baseUrl) {
        this.client = Downstream.restClient(baseUrl);
    }

    public AuthenticatedUser authenticate() {
        AuthenticatedUser user = Downstream.get(client, "autenticación", AuthenticatedUser.class, null,
                "/api/v1/auth/me");
        if (user.userId() == null) {
            throw Downstream.invalidResponse("autenticación");
        }
        return user;
    }

    /** Solo ADMIN y OPERADOR pueden consultar a otros usuarios. */
    public void requireActiveUser(UUID userId) {
        UserSummary user = Downstream.get(client, "usuarios", UserSummary.class,
                "El usuario indicado no existe", "/api/v1/users/{id}", userId);
        if (Boolean.FALSE.equals(user.estado())) {
            throw new BussinessException(HttpStatus.UNPROCESSABLE_ENTITY, "El usuario indicado está inactivo");
        }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record UserSummary(UUID id, Boolean estado) {
    }
}
