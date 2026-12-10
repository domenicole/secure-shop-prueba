FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /app

COPY pom.xml ./
COPY src ./src
RUN mvn -B -DskipTests package

FROM eclipse-temurin:21-jre
WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --no-create-home app

COPY --from=build /app/target/order-0.0.1-SNAPSHOT.jar /app/order.jar

USER app
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "/app/order.jar"]
