import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig, normalizePath, type Plugin } from "vite";

const pages = new Map(
    ["home", "culture", "equipment", "gallery"].map((name) => [
        name,
        normalizePath(fileURLToPath(new URL(`./src/pages/${name}.html`, import.meta.url)))
    ])
);

function includePages(): Plugin {
    return {
        name: "include-pages",
        transformIndexHtml: {
            order: "pre",
            handler(html) {
                return html.replace(/<!-- page:(\w+) -->/g, (_, name: string) => {
                    const file = pages.get(name);
                    if (!file) throw new Error(`Unknown page: ${name}`);
                    return readFileSync(file, "utf8").trim();
                });
            }
        },
        handleHotUpdate({ file, server }) {
            if (![...pages.values()].includes(file)) return;
            server.ws.send({ type: "full-reload", path: "*" });
            return [];
        }
    };
}

export default defineConfig({
    base: "/FiveWeaponsHomepage/",
    plugins: [includePages()],
    test: {
        environment: "jsdom"
    }
});
