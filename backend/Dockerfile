# ==============================================================================
# Multi-stage Dockerfile cho Helix.API (.NET 10)
# ==============================================================================

# ------------------------------------------------------------------------------
# Stage 1: Build & Publish
# ------------------------------------------------------------------------------
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

# Copy NuGet.Config (đảm bảo package sources nuget.org được load đúng)
COPY ["NuGet.Config", "./"]

# Copy các file .csproj độc lập để tận dụng Docker cache layer khi dotnet restore
COPY ["src/Helix.API/Helix.API.csproj", "src/Helix.API/"]
COPY ["src/Helix.Application/Helix.Application.csproj", "src/Helix.Application/"]
COPY ["src/Helix.Domain/Helix.Domain.csproj", "src/Helix.Domain/"]
COPY ["src/Helix.Infrastructure/Helix.Infrastructure.csproj", "src/Helix.Infrastructure/"]
COPY ["src/Helix.Shared/Helix.Shared.csproj", "src/Helix.Shared/"]

# Restore dependencies
RUN dotnet restore "src/Helix.API/Helix.API.csproj"

# Copy toàn bộ source code backend
COPY . .

# Publish ứng dụng ra thư mục /app/publish
WORKDIR "/src/src/Helix.API"
RUN dotnet publish "Helix.API.csproj" -c Release -o /app/publish /p:UseAppHost=false

# ------------------------------------------------------------------------------
# Stage 2: Runtime Image (gọn nhẹ, bảo mật)
# ------------------------------------------------------------------------------
FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS final
WORKDIR /app

# Khai báo port 8080 (chuẩn mặc định của ASP.NET Core từ .NET 8 trở đi)
EXPOSE 8080
ENV ASPNETCORE_HTTP_PORTS=8080

# Copy kết quả publish từ build stage
COPY --from=build /app/publish .

# Chạy ứng dụng
ENTRYPOINT ["dotnet", "Helix.API.dll"]
