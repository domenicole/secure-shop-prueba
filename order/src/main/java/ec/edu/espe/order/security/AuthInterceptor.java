package ec.edu.espe.order.security;

import ec.edu.espe.order.client.UserClient;
import ec.edu.espe.order.exception.BussinessException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

import java.util.List;

/** Exige un token Bearer válido y lo comprueba contra el microservicio de usuarios. */
@Component
@RequiredArgsConstructor
public class AuthInterceptor implements HandlerInterceptor {

    public static final String USER_ATTRIBUTE = "authenticatedUser";

    private static final List<String> ALLOWED_ROLES = List.of("ADMIN", "OPERADOR", "CLIENTE", "VENDEDOR");

    private final UserClient userClient;

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        String header = request.getHeader(HttpHeaders.AUTHORIZATION);
        if (header == null || !header.regionMatches(true, 0, "Bearer ", 0, 7) || header.substring(7).isBlank()) {
            throw new BussinessException(HttpStatus.UNAUTHORIZED, "Se requiere un token de acceso");
        }

        AuthenticatedUser user = userClient.authenticate();
        if (ALLOWED_ROLES.stream().noneMatch(user::hasRole)) {
            throw new BussinessException(HttpStatus.FORBIDDEN,
                    "No posee los roles requeridos para realizar esta operación");
        }

        request.setAttribute(USER_ATTRIBUTE, user);
        return true;
    }
}
