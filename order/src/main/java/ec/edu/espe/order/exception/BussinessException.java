package ec.edu.espe.order.exception;

import lombok.Getter;
import org.springframework.http.HttpStatus;

@Getter
public class BussinessException extends RuntimeException {
    private final HttpStatus status;

    public BussinessException(HttpStatus status, String message) {
        super(message);
        this.status = status;
    }
}
