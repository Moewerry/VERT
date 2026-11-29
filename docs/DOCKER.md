## Using Docker

VERT listens on container port `80`. Docker Compose publishes it on host port `80` by default.

- [Using Docker Compose in BaoTa](#using-docker-compose-in-baota)
- [Manually building the image](#manually-building-the-image)

### Using Docker Compose in BaoTa

The host needs Docker with the Compose and Buildx plugins already installed. Bun, Node.js and npm are not needed on the host. The scripts do not install Docker or its plugins.

Upload the project source with its `docker-compose.yml` and shell scripts. From a terminal in the uploaded project directory, build and start the service:

```shell
./build_up_server.sh
```

- `./build_server.sh` builds the `vert` image using Docker's [bundled BuildKit](https://docs.docker.com/build/builders/) (`--builder default`, `DOCKER_BUILDKIT=1`, `COMPOSE_BAKE=false`). It does not bootstrap a separate `moby/buildkit` builder image.
- `./up_server.sh` starts VERT in the background using the local image, with `--no-build --pull never`. It does not build or download images. If the image is missing, run the build script first.
- `./build_up_server.sh` starts VERT only after a successful build.

The build downloads Bun and Caddy base images from `docker.1ms.run`, then installs npm packages from `https://mirrors.huaweicloud.com/repository/npm`, including the Vectorizer WASM tarball. It does not install operating-system packages. Dependency lifecycle scripts are disabled with `--ignore-scripts`; translation plugins come from local npm dependencies, and `DO_NOT_TRACK=1` [disables Bun crash reports and telemetry](https://bun.sh/docs/runtime/environment-variables). After dependency installation, the site compiles with `--network=none`. The build also prepares gzip versions and a size/checksum manifest for engine assets. Caddy negotiates compression automatically and serves the original file when compression is not supported. Engines remain lazy-loaded only when needed; each cached asset is validated before reuse, and missing or damaged files are downloaded individually. Automatic repair uses a plain-file retry without exposing transport details in the interface. A verified-cache load keeps the file card visible with a header spinner and disables conversion until ready; only an actual engine download shows the download overlay.

All Compose configuration values are declared directly in `docker-compose.yml`; no external environment-variable file is needed. To change a mirror or use an internal registry, edit `BUN_IMAGE`, `CADDY_IMAGE` and/or `NPM_REGISTRY` under `build.args` in that file. These settings select the download endpoints used by the build; the mirror services control their own upstream access.

Site settings such as `PUB_HOSTNAME` and `PUB_DISABLE_ALL_EXTERNAL_REQUESTS` are also declared under `build.args` and are compiled into the site. Compose disables the site's optional analytics requests by default. After changing any build argument, run `./build_up_server.sh` to rebuild the image and start the updated service.

Manage the running service in BaoTa under **Docker → 容器编排**. If you create the Compose project in the panel, use the uploaded source directory as the build context. [BaoTa Compose documentation](https://docs.bt.cn/user-guide/docker/compose)

The container serves the built site over HTTP using Caddy. Use `http://127.0.0.1:80` as the backend address when BaoTa handles domain access and HTTPS on the same host. To change the published port, edit the host port in the `ports` mapping (`"80:80"`) in `docker-compose.yml`, then run `./up_server.sh`. The container still listens on port `80`.

### Manually building the image

From the project directory, build a Docker image with the same domestic mirror defaults as Compose:

```shell
DOCKER_BUILDKIT=1 docker build --builder default -t vert-sh/vert \
    --build-arg PUB_ENV=production \
    --build-arg PUB_HOSTNAME=localhost:80 \
    --build-arg PUB_PLAUSIBLE_URL= \
    --build-arg PUB_DISABLE_ALL_EXTERNAL_REQUESTS=true .
```

You can then run it by using:

```shell
docker run -d \
    --pull never \
    --restart unless-stopped \
    -p 80:80 \
    --name "vert" \
    vert-sh/vert
```

This will do the following:

- Use the previously built image as the container `vert`, in detached mode
- Continuously restart the container until manually stopped
- Map `80/tcp` (host) to `80/tcp` (container)
