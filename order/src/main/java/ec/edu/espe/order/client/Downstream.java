package ec.edu.espe.order.client;

import ec.edu.espe.order.exception.BussinessException;
import ec.edu.espe.order.security.RequestIdFilter;
import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.MDC;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import java.net.http.HttpClient;
import java.time.Duration;
import java.util.Map;
import java.util.function.Supplier;

/** Llamadas a otros microservicios en nombre del usuario de la solicitud actual. */
final class Downstream {

    private Downstream() {
    }

    static RestClient restClient(String baseUrl) {
        HttpClient http = HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1)
                .connectTimeout(Duration.ofSeconds(2))
                .followRedirects(HttpClient.Redirect.NEVER)
                .build();
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(http);
        factory.setReadTimeout(Duration.ofSeconds(3));
        return RestClient.builder().baseUrl(baseUrl).requestFactory(factory).build();
    }

    /**
     * @param service         nombre del servicio, para los mensajes de error
     * @param notFoundMessage si no es null, un 400/404 del otro servicio se traduce a 422 con este mensaje
     */
    static <T> T get(RestClient client, String service, Class<T> type, String notFoundMessage,
                     String uri, Object... uriVariables) {
        T body = execute(service, notFoundMessage, () -> client.get()
                .uri(uri, uriVariables)
                .headers(Downstream::forwardHeaders)
                .retrieve()
                .body(type));
        if (body == null) {
            throw invalidResponse(service);
        }
        return body;
    }

    static void post(RestClient client, String service, Object body, String uri) {
        execute(service, null, () -> client.post()
                .uri(uri)
                .headers(Downstream::forwardHeaders)
                .body(body)
                .retrieve()
                .toBodilessEntity());
    }

    private static void forwardHeaders(HttpHeaders headers) {
        HttpServletRequest current =
                ((ServletRequestAttributes) RequestContextHolder.currentRequestAttributes()).getRequest();
        headers.set(HttpHeaders.AUTHORIZATION, current.getHeader(HttpHeaders.AUTHORIZATION));
        String requestId = MDC.get(RequestIdFilter.MDC_KEY);
        if (requestId != null) {
            headers.set(RequestIdFilter.HEADER, requestId);
        }
    }

    private static <T> T execute(String service, String notFoundMessage, Supplier<T> call) {
        try {
            return call.get();
        } catch (RestClientResponseException exception) {
            int status = exception.getStatusCode().value();
            if (status == 401) {
                throw new BussinessException(HttpStatus.UNAUTHORIZED, "Token inválido o sesión expirada");
            }
            if (status == 403) {
                throw new BussinessException(HttpStatus.FORBIDDEN, "Acceso denegado");
            }
            if (notFoundMessage != null && (status == 400 || status == 404)) {
                throw new BussinessException(HttpStatus.UNPROCESSABLE_ENTITY, notFoundMessage);
            }
            if (status == 409) {
                throw new BussinessException(HttpStatus.CONFLICT, detail(exception, service));
            }
            if (status == 429 || status >= 500) {
                throw unavailable(service);
            }
            throw invalidResponse(service);
        } catch (ResourceAccessException exception) {
            throw unavailable(service);
        } catch (RestClientException exception) {
            throw invalidResponse(service);
        }
    }

    /** FastAPI explica el rechazo en el campo "detail". */
    private static String detail(RestClientResponseException exception, String service) {
        try {
            Map<?, ?> body = exception.getResponseBodyAs(Map.class);
            if (body != null && body.get("detail") instanceof String detail) {
                return detail;
            }
        } catch (RuntimeException ignored) {
            // Cuerpo ilegible: se usa el mensaje genérico
        }
        return "El servicio de " + service + " rechazó la operación";
    }

    static BussinessException invalidResponse(String service) {
        return new BussinessException(HttpStatus.BAD_GATEWAY, "Respuesta inválida del servicio de " + service);
    }

    private static BussinessException unavailable(String service) {
        return new BussinessException(HttpStatus.SERVICE_UNAVAILABLE,
                "El servicio de " + service + " no está disponible");
    }
}
