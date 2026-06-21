@echo off
echo ========================================
echo 生鲜经营数据面板 - 启动脚本
echo ========================================
echo.

echo [1/4] 启动 PostgreSQL 数据库...
docker-compose up -d postgres
timeout /t 5 /nobreak

echo.
echo [2/4] 启动 8876 订单聚合统计服务...
cd service-8876
call npm install
start "8876-订单聚合服务" cmd /k "npm run dev"
cd ..
timeout /t 3 /nobreak

echo.
echo [3/4] 启动 3874 数据面板后端服务...
cd dashboard-3874\backend
call npm install
start "3874-面板后端" cmd /k "npm run dev"
cd ..\..
timeout /t 3 /nobreak

echo.
echo [4/4] 启动 3874 数据面板前端服务...
cd dashboard-3874\frontend
call npm install
start "3874-面板前端" cmd /k "npm start"
cd ..\..

echo.
echo ========================================
echo 服务启动完成！
echo ========================================
echo 8876 聚合服务: http://localhost:8876
echo 3874 数据面板: http://localhost:3000
echo ========================================
echo.
echo 如需生成示例数据，请运行:
echo   cd scripts ^&^& npm install ^&^& npm run generate-data
echo.
pause
