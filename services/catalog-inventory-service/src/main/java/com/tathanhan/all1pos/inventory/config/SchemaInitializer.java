package com.tathanhan.all1pos.inventory.config;

import jakarta.annotation.PostConstruct;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

@Component
public class SchemaInitializer {

    private final JdbcTemplate jdbc;
    private final String schema;

    public SchemaInitializer(JdbcTemplate jdbc, @Value("${app.schema:inventory}") String schema) {
        this.jdbc = jdbc;
        this.schema = schema;
    }

    @PostConstruct
    public void init() {
        try {
            jdbc.execute("CREATE SCHEMA IF NOT EXISTS " + schema);
        } catch (Exception ignored) {
            // H2 or pre-created schema
        }

        jdbc.execute("""
                CREATE TABLE IF NOT EXISTS warehouses (
                    id VARCHAR(64) PRIMARY KEY,
                    workspace_id VARCHAR(64) NOT NULL,
                    code VARCHAR(40) NOT NULL,
                    name VARCHAR(160) NOT NULL,
                    address TEXT DEFAULT '',
                    is_default BOOLEAN NOT NULL DEFAULT FALSE,
                    active BOOLEAN NOT NULL DEFAULT TRUE,
                    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE (workspace_id, code)
                )
                """);

        jdbc.execute("""
                CREATE TABLE IF NOT EXISTS products (
                    id VARCHAR(64) PRIMARY KEY,
                    workspace_id VARCHAR(64) NOT NULL,
                    sku VARCHAR(80) NOT NULL,
                    barcode VARCHAR(80),
                    name VARCHAR(200) NOT NULL,
                    unit VARCHAR(32) NOT NULL DEFAULT 'Cái',
                    price_vnd BIGINT NOT NULL DEFAULT 0,
                    cost_vnd BIGINT NOT NULL DEFAULT 0,
                    low_stock_threshold INTEGER NOT NULL DEFAULT 5,
                    active BOOLEAN NOT NULL DEFAULT TRUE,
                    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE (workspace_id, sku)
                )
                """);

        jdbc.execute("""
                CREATE TABLE IF NOT EXISTS stock_levels (
                    id VARCHAR(64) PRIMARY KEY,
                    workspace_id VARCHAR(64) NOT NULL,
                    warehouse_id VARCHAR(64) NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
                    product_id VARCHAR(64) NOT NULL REFERENCES products(id) ON DELETE CASCADE,
                    on_hand INTEGER NOT NULL DEFAULT 0,
                    reserved INTEGER NOT NULL DEFAULT 0,
                    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE (warehouse_id, product_id)
                )
                """);

        jdbc.execute("""
                CREATE TABLE IF NOT EXISTS stock_reservations (
                    id VARCHAR(64) PRIMARY KEY,
                    workspace_id VARCHAR(64) NOT NULL,
                    idempotency_key VARCHAR(128) NOT NULL,
                    order_code VARCHAR(80) NOT NULL,
                    warehouse_id VARCHAR(64) NOT NULL,
                    items_json TEXT NOT NULL,
                    status VARCHAR(24) NOT NULL DEFAULT 'RESERVED',
                    reason TEXT,
                    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE (workspace_id, idempotency_key)
                )
                """);

        jdbc.execute("""
                CREATE TABLE IF NOT EXISTS stock_movements (
                    id VARCHAR(64) PRIMARY KEY,
                    workspace_id VARCHAR(64) NOT NULL,
                    warehouse_id VARCHAR(64) NOT NULL,
                    product_id VARCHAR(64) NOT NULL,
                    movement_type VARCHAR(24) NOT NULL,
                    qty_delta INTEGER NOT NULL,
                    reference_code VARCHAR(80),
                    note TEXT DEFAULT '',
                    actor_id VARCHAR(64),
                    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
                )
                """);
    }
}
