/**
 * Test config, kept separate from vite.config.ts on purpose.
 *
 * The suite lives in tests/ rather than next to the components because
 * tsconfig.json includes "src", and a test file importing "vitest" from
 * inside src would add unresolved-module errors to a typecheck that
 * currently has a known, fixed set of three.
 *
 * The plugins and the "src" alias are repeated from vite.config.ts because
 * the components import through that alias and render real SVG imports; the
 * server/proxy half of that config is irrelevant here.
 */
import react from '@vitejs/plugin-react';
import svgr from 'vite-plugin-svgr';
import path from 'path';

// A plain object rather than defineConfig from "vitest/config": the runner is
// invoked through npx, so vitest is not resolvable from this directory when
// the config itself is loaded. The shape is the same either way.
export default {
    plugins: [
        svgr({
            svgrOptions: { exportType: 'named', ref: true, svgo: false, titleProp: true },
            include: '**/*.svg',
        }),
        react(),
    ],
    resolve: {
        alias: {
            src: path.resolve(import.meta.dirname, 'src'),
        },
    },
    test: {
        environment: 'jsdom',
        globals: false,
        // Stylesheets are not under test and compiling them only slows the run.
        css: false,
        include: ['tests/**/*.test.{ts,tsx}'],
    },
};
