FROM eclipse-temurin:21-jdk-alpine AS build
WORKDIR /workspace
COPY .mvn/ .mvn/
COPY mvnw pom.xml ./
RUN chmod +x mvnw && ./mvnw dependency:go-offline -B -q
COPY src ./src
RUN ./mvnw package -DskipTests -B -q && cp target/catalog-inventory-service-*.jar app.jar

FROM eclipse-temurin:21-jre-alpine
WORKDIR /app
RUN addgroup -S app && adduser -S -G app app
COPY --from=build --chown=app:app /workspace/app.jar app.jar
USER app
EXPOSE 4611
HEALTHCHECK --interval=15s --timeout=5s --start-period=25s --retries=4 \
  CMD wget -qO- http://127.0.0.1:4611/ready >/dev/null || exit 1
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=72", "-jar", "/app/app.jar"]
