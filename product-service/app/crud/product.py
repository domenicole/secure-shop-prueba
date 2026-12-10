from datetime import datetime
from datetime import datetime, timezone

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.models.product import Product
from app.schemas.product import ProductCreate, ProductUpdate, StockAdjustment


def create_product(db: Session, obj_in: ProductCreate) -> Product:
    db_obj = Product(**obj_in.model_dump())
    db.add(db_obj)
    db.commit()
    db.refresh(db_obj)
    return db_obj


def get_product(db: Session, product_id):
    stmt = select(Product).where(
        Product.id == product_id,
        Product.fecha_eliminacion.is_(None),
    )
    return db.scalar(stmt)


def get_products(db: Session, skip: int = 0, limit: int = 20):
    stmt = (
        select(Product)
        .where(Product.fecha_eliminacion.is_(None))
        .offset(skip)
        .limit(limit)
        .order_by(Product.nombre.asc())
    )
    return db.scalars(stmt).all()


def update_product(db: Session, db_obj: Product, obj_in: ProductUpdate) -> Product:
    update_data = obj_in.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(db_obj, field, value)

    db.commit()
    db.refresh(db_obj)
    return db_obj


def adjust_stock(db: Session, adjustments: list[StockAdjustment]):
    """Aplica todos los ajustes o ninguno.

    Devuelve None si se aplicaron, o el id del producto que lo impidió.
    """
    # Orden fijo para evitar interbloqueos entre ajustes simultáneos
    for adjustment in sorted(adjustments, key=lambda a: a.product_id):
        stmt = update(Product).where(
            Product.id == adjustment.product_id,
            Product.stock + adjustment.delta >= 0,
        )
        # Solo se vende un producto vigente; devolver unidades siempre se permite
        if adjustment.delta < 0:
            stmt = stmt.where(
                Product.estado.is_(True),
                Product.fecha_eliminacion.is_(None),
            )
        result = db.execute(stmt.values(stock=Product.stock + adjustment.delta))
        if result.rowcount != 1:
            db.rollback()
            return adjustment.product_id

    db.commit()
    return None


def delete_product(db: Session, db_obj: Product) -> Product:
    db_obj.estado = False
    db_obj.fecha_eliminacion = datetime.now(timezone.utc)
    db.commit()
    db.refresh(db_obj)
    return db_obj