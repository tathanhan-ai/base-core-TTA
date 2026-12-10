package com.tathanhan.all1pos.orders.config;

import jakarta.annotation.PostConstruct;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

@Component
public class SchemaInitializer {

    private final JdbcTemplate jdbc;
    private final String schema;

    public SchemaInitializer(JdbcTemplate jdbc, @Value("${app.schema:orders}") String schema) {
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
                CREATE TABLE IF NOT EXISTS pos_shifts (
                    id VARCHAR(64) PRIMARY KEY,
                    workspace_id VARCHAR(64) NOT NULL,
                    warehouse_id VARCHAR(64),
                    cashier_id VARCHAR(64) NOT NULL,
                    cashier_name VARCHAR(120) NOT NULL DEFAULT '',
                    status VARCHAR(24) NOT NULL DEFAULT 'OPEN',
                    opening_cash_vnd BIGINT NOT NULL DEFAULT 0,
                    cash_sales_vnd BIGINT NOT NULL DEFAULT 0,
                    transfer_sales_vnd BIGINT NOT NULL DEFAULT 0,
                    order_count INTEGER NOT NULL DEFAULT 0,
                    actual_cash_vnd BIGINT,
                    variance_vnd BIGINT,
                    note TEXT DEFAULT '',
                    opened_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    closed_at TIMESTAMP WITH TIME ZONE
                )
                """);

        jdbc.execute("""
                CREATE TABLE IF NOT EXISTS pos_orders (
                    id VARCHAR(64) PRIMARY KEY,
                    workspace_id VARCHAR(64) NOT NULL,
                    order_code VARCHAR(80) NOT NULL UNIQUE,
                    channel VARCHAR(24) NOT NULL DEFAULT 'POS_COUNTER',
                    warehouse_id VARCHAR(64),
                    shift_id VARCHAR(64),
                    conversation_id VARCHAR(80),
                    customer_name VARCHAR(160) NOT NULL DEFAULT 'Khách lẻ',
                    customer_phone VARCHAR(32) DEFAULT '',
                    shipping_address TEXT DEFAULT '',
                    payment_method VARCHAR(24) NOT NULL DEFAULT 'CASH',
                    payment_status VARCHAR(24) NOT NULL DEFAULT 'PENDING',
                    packing_status VARCHAR(24) NOT NULL DEFAULT 'NEW',
                    order_status VARCHAR(24) NOT NULL DEFAULT 'CONFIRMED',
                    carrier_code VARCHAR(32),
                    tracking_code VARCHAR(80),
                    subtotal_vnd BIGINT NOT NULL DEFAULT 0,
                    discount_vnd BIGINT NOT NULL DEFAULT 0,
                    shipping_fee_vnd BIGINT NOT NULL DEFAULT 0,
                    total_vnd BIGINT NOT NULL DEFAULT 0,
                    cod_amount_vnd BIGINT NOT NULL DEFAULT 0,
                    cod_reconciled BOOLEAN NOT NULL DEFAULT FALSE,
                    cod_payout_ref VARCHAR(80),
                    qr_url TEXT,
                    reservation_key VARCHAR(128),
                    note TEXT DEFAULT '',
                    created_by VARCHAR(64),
                    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
                )
                """);

        jdbc.execute("""
                CREATE TABLE IF NOT EXISTS pos_order_items (
                    id VARCHAR(64) PRIMARY KEY,
                    order_id VARCHAR(64) NOT NULL REFERENCES pos_orders(id) ON DELETE CASCADE,
                    product_id VARCHAR(64),
                    sku VARCHAR(80),
                    name VARCHAR(200) NOT NULL,
                    quantity INTEGER NOT NULL DEFAULT 1,
                    unit_price_vnd BIGINT NOT NULL DEFAULT 0,
                    line_total_vnd BIGINT NOT NULL DEFAULT 0
                )
                """);

        jdbc.execute("""
                CREATE TABLE IF NOT EXISTS packing_batches (
                    id VARCHAR(64) PRIMARY KEY,
                    workspace_id VARCHAR(64) NOT NULL,
                    batch_code VARCHAR(64) NOT NULL UNIQUE,
                    name VARCHAR(160) NOT NULL,
                    status VARCHAR(24) NOT NULL DEFAULT 'OPEN',
                    order_codes_json TEXT NOT NULL DEFAULT '[]',
                    packed_codes_json TEXT NOT NULL DEFAULT '[]',
                    total_orders INTEGER NOT NULL DEFAULT 0,
                    packed_orders INTEGER NOT NULL DEFAULT 0,
                    created_by VARCHAR(64),
                    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    completed_at TIMESTAMP WITH TIME ZONE
                )
                """);

        jdbc.execute("""
                CREATE TABLE IF NOT EXISTS order_returns (
                    id VARCHAR(64) PRIMARY KEY,
                    workspace_id VARCHAR(64) NOT NULL,
                    order_id VARCHAR(64) NOT NULL,
                    order_code VARCHAR(80) NOT NULL,
                    reason TEXT NOT NULL DEFAULT '',
                    refund_vnd BIGINT NOT NULL DEFAULT 0,
                    restocked BOOLEAN NOT NULL DEFAULT TRUE,
                    created_by VARCHAR(64),
                    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
                )
                """);
    }
}
