package ec.edu.espe.order.repository;

import ec.edu.espe.order.entity.Order;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;

public interface OrderRepository extends JpaRepository<Order, UUID> {

    Optional<Order> findByIdAndDeletedAtIsNull(UUID id);

    Page<Order> findByDeletedAtIsNull(Pageable pageable);

    Page<Order> findByUserIdAndDeletedAtIsNull(UUID userId, Pageable pageable);

}
