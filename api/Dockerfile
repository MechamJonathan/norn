# Norn API image (design §13.2): build with the .NET SDK, run on the small ASP.NET runtime.
# Build from the repo root:  docker build -f api/Dockerfile -t norn-api .

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
# Restore first, in its own layer, so code changes don't re-download packages.
COPY api/src/Norn.Api/Norn.Api.csproj api/src/Norn.Api/
RUN dotnet restore api/src/Norn.Api/Norn.Api.csproj
COPY api/src/Norn.Api/ api/src/Norn.Api/
RUN dotnet publish api/src/Norn.Api/Norn.Api.csproj -c Release -o /app --no-restore /p:UseAppHost=false

# Debian-based runtime: includes tzdata for time zones (design §10.4).
FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=build /app ./

# Which build this is (the git commit SHA), reported at /api/v1/health/version.
ARG NORN_VERSION=dev
ENV NORN_VERSION=$NORN_VERSION \
    ASPNETCORE_HTTP_PORTS=8080 \
    DOTNET_gcServer=0
LABEL org.opencontainers.image.source="https://github.com/MechamJonathan/norn" \
      org.opencontainers.image.revision=$NORN_VERSION \
      org.opencontainers.image.description="Norn API"

# Run as the image's built-in non-root user.
USER $APP_UID
EXPOSE 8080
ENTRYPOINT ["dotnet", "Norn.Api.dll"]
