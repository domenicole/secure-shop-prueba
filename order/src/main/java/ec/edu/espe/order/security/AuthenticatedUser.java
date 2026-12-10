package ec.edu.espe.order.security;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import java.util.List;
import java.util.UUID;

/** Respuesta de GET /api/v1/auth/me del microservicio de usuarios. */
@JsonIgnoreProperties(ignoreUnknown = true)
public record AuthenticatedUser(UUID userId, String username, String email, List<String> roles) {

    public boolean hasRole(String role) {
        return roles != null && roles.stream().anyMatch(r -> r.trim().equalsIgnoreCase(role));
    }

    public boolean isAdmin() {
        return hasRole("ADMIN");
    }

    /** ADMIN y OPERADOR gestionan las órdenes de cualquier usuario. */
    public boolean isStaff() {
        return isAdmin() || hasRole("OPERADOR");
    }
}
