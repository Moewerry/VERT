## Using Docker

VERT listens on container port `80`. Docker Compose publishes it on host port `80` by default.

- [Using Docker Compose in BaoTa](#using-docker-compose-in-baota)
- [Manually building the image](#manually-building-the-image)
- [Using the upstream image](#using-the-upstream-image)

### Using Docker Compose in BaoTa

Upload the project source with its `docker-compose.yml` and shell scripts. From a terminal in the uploaded project directory, build and start the service:

```shell
./build_up_server.sh
```

- `./build_server.sh` builds the `vert` image.
- `./up_server.sh` starts VERT in the background using the local image. If the image is missing, run the build script first.
- `./build_up_server.sh` starts VERT only after a successful build.

The Docker build uses Bun and Caddy images from `docker.1ms.run` and installs npm packages from Huawei Cloud. The translation plugins are installed as locked npm dependencies, and the build compiles the site with networking disabled after package installation. Compose disables the site's optional analytics requests by default. If you use a different mirror or an internal registry, set `BUN_IMAGE`, `CADDY_IMAGE` and/or `NPM_REGISTRY` in the project's `.env` file or shell environment.

Manage the running service in BaoTa under **Docker → 容器编排**. If you create the Compose project in the panel, use the uploaded source directory as the build context. [BaoTa Compose documentation](https://docs.bt.cn/user-guide/docker/compose)

The container serves the built site over HTTP using Caddy. Use `http://127.0.0.1:80` as the backend address when BaoTa handles domain access and HTTPS on the same host. To change the published port, set `PORT` in the Compose project's `.env` file or environment. The container still listens on port `80`.

### Manually building the image

From the project directory, build a Docker image with:

```shell
docker build -t vert-sh/vert \
    --build-arg PUB_ENV=production \
    --build-arg PUB_HOSTNAME=vert.sh \
    --build-arg PUB_PLAUSIBLE_URL=https://plausible.example.com \
    --build-arg PUB_DISABLE_ALL_EXTERNAL_REQUESTS=false .
```

You can then run it by using:

```shell
docker run -d \
    --restart unless-stopped \
    -p 80:80 \
    --name "vert" \
    vert-sh/vert
```

This will do the following:

- Use the previously built image as the container `vert`, in detached mode
- Continuously restart the container until manually stopped
- Map `80/tcp` (host) to `80/tcp` (container)

### Using the upstream image

The upstream project publishes an image with its own build-time settings, including `PUB_PLAUSIBLE_URL`. To deploy this checkout or use custom build arguments, build from source with either method above.

```shell
docker run -d \
    --restart unless-stopped \
    -p 80:80 \
    --name "vert" \
    ghcr.io/vert-sh/vert:latest
```
