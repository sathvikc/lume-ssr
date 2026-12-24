# Render a database-backed list without client scripts

This local Node example uses a temporary, real SQLite database with four fictional supplies. It uses [Node 22.13 or later](https://nodejs.org/download/release/v22.13.0/docs/api/sqlite.html) for `node:sqlite` (tested on Node 22.24 and 24.24). Node 22 still reports its SQLite experimental warning. The renderer itself still supports Node 18; neither it nor this example needs a third-party runtime dependency.

After installing the local package as described in the [README](../../README.md), run:

```sh
node node_modules/lume-ssr/examples/sqlite-list/server.mjs
```

Open the printed loopback address. To run the included HTTP checks, use

```sh
node --unhandled-rejections=strict node_modules/lume-ssr/examples/sqlite-list/verify.mjs
```

Search by supply name with a normal GET form. One item has no stock record, so it displays "Stock unavailable" instead of showing a false quantity or losing its neighbors.

The server validates the path, method and query before opening the request's read-only database handle. HEAD performs no queries. SQL parameters are bound values, and the list has an explicit order and limit. The four rows run independently: each waits briefly before reading stock, which deliberately makes the first row slower. The document retains SQL order, escapes names through h(), and is buffered before the response commits. A missing stock record is an anticipated row-level absence, not an unexpected SQL exception; other query failures return a generic 500 instead of a misleading successful list.

## Work and cancellation

The request invokes async row components with h() after the list query; this is lazy with respect to request handling, **not** a pull-driven stream or a claim that h() defers invocation. For early ordered output, use the [ordered report recipe](../ordered-report/README.md).

The Node response's close event cancels the request's cooperative timers. Each row checks the abort signal before its actual detail query. All started rows settle before the shared request handle closes, including when one row fails. The temporary database is removed when the local server shuts down normally. A process kill can leave the temporary file. The example records the last 100 local request runs for testing. Its completion flag means the response was ended, not that a client acknowledged delivery.

DatabaseSync executes SQL synchronously on the Node event loop. A socket disconnect cannot interrupt a SQL statement already executing; the cancellable wait illustrates the boundary before a query, not driver-level cancellation. In a real async driver, pass its supported cancellation mechanism and bound concurrency; for large or remote data sets consider a join or a batch query rather than one detail query per row. This four-row teaching example is not a database performance recommendation.

No account, external service, browser JavaScript, bundler, or lume-js is used. The application controls database access and HTTP status; the renderer controls HTML. Real apps need authorization, operational limits and suitable error logging.
