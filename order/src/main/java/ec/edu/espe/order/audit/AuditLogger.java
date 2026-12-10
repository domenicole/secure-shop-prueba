package ec.edu.espe.order.audit;

import ec.edu.espe.order.dto.OrderResponse;
import ec.edu.espe.order.entity.OrderStatus;
import ec.edu.espe.order.security.AuthenticatedUser;
import ec.edu.espe.order.security.RequestIdFilter;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.stereotype.Component;

import java.util.UUID;

/** Eventos de auditoría de órdenes. Nunca registra cabeceras, tokens ni cuerpos de la solicitud. */
@Component
public class AuditLogger {

    private static final Logger log = LoggerFactory.getLogger("AUDIT");

    public void orderCreated(AuthenticatedUser actor, OrderResponse order) {
        log.info("action=ORDER_CREATED orderId={} ownerId={} status={} total={} {}",
                order.getId(), order.getUserId(), order.getStatus(), order.getTotal(), context(actor));
    }

    public void statusChanged(AuthenticatedUser actor, UUID orderId, OrderStatus from, OrderStatus to) {
        log.info("action=ORDER_STATUS_CHANGED orderId={} from={} to={} {}", orderId, from, to, context(actor));
    }

    public void orderDeleted(AuthenticatedUser actor, UUID orderId) {
        log.info("action=ORDER_DELETED orderId={} {}", orderId, context(actor));
    }

    private static String context(AuthenticatedUser actor) {
        return "actorId=" + actor.userId() + " roles=" + actor.roles() + " requestId=" + MDC.get(RequestIdFilter.MDC_KEY);
    }
}
