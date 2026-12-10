package ec.edu.espe.order.entity;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.Check;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.math.BigDecimal;
import java.util.UUID;

@Entity
@Table(name = "order_items",
        uniqueConstraints = {
                @UniqueConstraint(name = "uq_order_item", columnNames = {"order_id", "product_id"})
        },
        indexes = @Index(name = "idx_order_item_product_id", columnList = "product_id")
)
// Mismas restricciones que order/db/schema.sql, para que también existan en la BD de pruebas.
@Check(name = "chk_items_quantity", constraints = "quantity > 0")
@Check(name = "chk_items_unit_price", constraints = "unit_price >= 0")
@Check(name = "chk_items_subtotal", constraints = "subtotal >= 0")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class OrderItem {
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @JdbcTypeCode(SqlTypes.CHAR)
    @Column(name = "id", nullable = false, updatable = false, columnDefinition = "char(36)")
    private UUID Id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "order_id",
            nullable = false,
            foreignKey = @ForeignKey(name = "fk_items_order")
    )
    private Order order;

    @JdbcTypeCode(SqlTypes.CHAR)
    @Column(name = "product_id", nullable = false, columnDefinition = "char(36)")
    private UUID productId;

    @Column(name = "product_name", length = 150, nullable = false)
    private String productName;

    @Column(name = "product_sku", length = 50, nullable = false)
    private String productSku;

    @Column(name = "unit_price", nullable = false, precision = 14, scale = 2)
    private BigDecimal unitPrice;

    @Column(name = "quantity", nullable = false)
    private Integer quantity;

    @Column(name = "subtotal", nullable = false, precision = 14, scale = 2)
    private BigDecimal subtotal;
}
