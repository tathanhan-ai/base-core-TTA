# AirLink eSIM

Nền tảng bán và quản lý eSIM du lịch — gồm 2 phần: `frontend/` (Next.js) và `backend/` (Express + MongoDB, kiến trúc monolith MVC).

## Cấu trúc

```
base-core-TTA/
├── frontend/     Next.js + Tailwind v4 + shadcn/ui — 1 app duy nhất (khách hàng + admin)
├── backend/      Express + Mongoose — MVC (models/controllers/services/api/middlewares)
└── docker-compose.yml
```

## Chạy nhanh (Docker)

```powershell
docker compose up -d --build
```

- Frontend: http://localhost:3000
- Backend: http://localhost:4000 (health: `/api/v1/health`)
- MongoDB: `localhost:27019` (map ra ngoài; bên trong container luôn là `27017`)

## Chạy khi code (không cần Docker)

```powershell
# backend
cd backend
npm install
npm start          # nodemon, hot reload

# frontend
cd frontend
npm install
npm run dev
```

Yêu cầu MongoDB chạy sẵn ở `localhost:27017` (dùng bản cài native hoặc container Docker riêng).

## Env

Mỗi app có đúng 1 file `.env` (đã commit sẵn, không dùng `.env.example`):

- `backend/.env` — `PORT`, `MONGO_URI`, `JWT_SECRET`, `CORS_ORIGIN`...
- `frontend/.env` — `NEXT_PUBLIC_API_URL`

## Trạng thái

Khung sườn (Phase 1) đã xong: frontend ↔ backend ↔ MongoDB thông suốt, Docker build gọn (không copy `node_modules` từ host, dùng Next.js `output: standalone`).

Nghiệp vụ (auth, sim-plans, orders, payments, admin panel...) đang được chuyển từ hệ thống cũ sang.
