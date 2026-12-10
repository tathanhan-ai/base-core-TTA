package com.tathanhan.all1pos.inventory.config;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import javax.crypto.SecretKey;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.UUID;

/**
 * Dual-mode zero-dependency auth filter for ALL1 POS microservices:
 * accepts either internal X-ALL1-App-Key (from gw.all1.vn / peer services)
 * or offline-verified all1crm_session cookie / Bearer JWT (shared .all1.vn SSO).
 */
@Component
public class ServiceAuthFilter extends OncePerRequestFilter {

    public static final String ATTR_REQUEST_ID = "all1.requestId";
    public static final String ATTR_USER_ID = "all1.userId";
    public static final String ATTR_WORKSPACE_ID = "all1.workspaceId";

    private final String appKey;
    private final SecretKey jwtKey;
    private final boolean requireAuth;

    public ServiceAuthFilter(
            @Value("${app.gateway-app-key:}") String appKey,
            @Value("${app.jwt.secret:}") String jwtSecret,
            @Value("${app.require-auth:true}") boolean requireAuth
    ) {
        this.appKey = appKey == null ? "" : appKey.trim();
        this.jwtKey = (jwtSecret != null && jwtSecret.getBytes(StandardCharsets.UTF_8).length >= 32)
                ? Keys.hmacShaKeyFor(jwtSecret.getBytes(StandardCharsets.UTF_8))
                : null;
        this.requireAuth = requireAuth;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
            throws ServletException, IOException {
        String requestId = req.getHeader("X-Request-Id");
        if (requestId == null || requestId.isBlank()) requestId = UUID.randomUUID().toString();
        req.setAttribute(ATTR_REQUEST_ID, requestId);
        res.setHeader("X-Request-Id", requestId);

        String path = req.getRequestURI();
        if ("OPTIONS".equalsIgnoreCase(req.getMethod())
                || "/health".equals(path)
                || "/ready".equals(path)
                || "/".equals(path)
                || "/manifest".equals(path)) {
            chain.doFilter(req, res);
            return;
        }

        String wsHeader = req.getHeader("X-Workspace-Id");
        String workspaceId = (wsHeader != null && !wsHeader.isBlank()) ? wsHeader.trim() : "default";
        String userId = "gateway";

        boolean authenticated = false;
        String providedKey = req.getHeader("X-ALL1-App-Key");
        if (!appKey.isEmpty() && providedKey != null && timingSafeEquals(providedKey.trim(), appKey)) {
            authenticated = true;
            String hdrUser = req.getHeader("X-User-Id");
            if (hdrUser != null && !hdrUser.isBlank()) userId = hdrUser.trim();
        } else if (jwtKey != null) {
            String token = extractSessionToken(req);
            if (token != null) {
                try {
                    Claims claims = Jwts.parser().verifyWith(jwtKey).build().parseSignedClaims(token).getPayload();
                    if (claims.get("typ") == null && claims.getSubject() != null) {
                        authenticated = true;
                        userId = claims.getSubject();
                        String impWs = claims.get("impWs", String.class);
                        if (impWs != null && !impWs.isBlank() && "default".equals(workspaceId)) {
                            workspaceId = impWs;
                        }
                    }
                } catch (Exception ignored) {
                    authenticated = false;
                }
            }
        }

        if (!authenticated && requireAuth) {
            res.setStatus(401);
            res.setContentType("application/json;charset=UTF-8");
            res.getWriter().write("{\"code\":\"UNAUTHORIZED\",\"message\":\"Missing or invalid session or X-ALL1-App-Key\",\"requestId\":\"" + requestId + "\"}");
            return;
        }

        req.setAttribute(ATTR_USER_ID, userId);
        req.setAttribute(ATTR_WORKSPACE_ID, workspaceId);

        long start = System.currentTimeMillis();
        try {
            chain.doFilter(req, res);
        } finally {
            long latency = System.currentTimeMillis() - start;
            System.out.printf(
                    "{\"ts\":\"%s\",\"service\":\"catalog-inventory-service\",\"level\":\"%s\",\"event\":\"http_request\",\"requestId\":\"%s\",\"method\":\"%s\",\"path\":\"%s\",\"status\":%d,\"latencyMs\":%d,\"workspaceId\":\"%s\"}%n",
                    Instant.now(), res.getStatus() >= 500 ? "error" : "info",
                    requestId, req.getMethod(), path, res.getStatus(), latency, workspaceId
            );
        }
    }

    private static String extractSessionToken(HttpServletRequest req) {
        if (req.getCookies() != null) {
            for (Cookie c : req.getCookies()) {
                if ("all1crm_session".equals(c.getName()) && c.getValue() != null && !c.getValue().isBlank()) {
                    return c.getValue().trim();
                }
            }
        }
        String auth = req.getHeader("Authorization");
        if (auth != null && auth.regionMatches(true, 0, "Bearer ", 0, 7)) {
            String t = auth.substring(7).trim();
            return t.isEmpty() ? null : t;
        }
        return null;
    }

    private static boolean timingSafeEquals(String a, String b) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return MessageDigest.isEqual(
                    md.digest(a.getBytes(StandardCharsets.UTF_8)),
                    md.digest(b.getBytes(StandardCharsets.UTF_8))
            );
        } catch (Exception e) {
            return false;
        }
    }
}
