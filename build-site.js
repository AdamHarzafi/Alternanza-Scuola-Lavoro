const fs = require('node:fs');
const path = require('node:path');
const CleanCSS = require('clean-css');
const { minify: minifyHtml } = require('html-minifier-terser');
const { minify: minifyJavaScript } = require('terser');
const { assetDirectories, isPublicFile } = require('./site-files.cjs');

const projectRoot = __dirname;
const distRoot = path.join(projectRoot, 'dist');
const clientRoot = path.join(distRoot, 'client');
const serverRoot = path.join(distRoot, 'server');
const securityHeaders = {
    'Content-Security-Policy': "frame-ancestors 'none'",
    'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
    'Permissions-Policy': 'geolocation=(), payment=(), usb=()',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'X-Permitted-Cross-Domain-Policies': 'none'
};

if (path.dirname(distRoot) !== projectRoot || path.basename(distRoot) !== 'dist') {
    throw new Error('Build output must remain inside the project dist directory.');
}

async function minifyScript(source) {
    const result = await minifyJavaScript(source, {
        compress: true,
        mangle: true,
        format: { comments: /^!/ }
    });
    if (result.code) return result.code;
    if (!source.trim()) return '';
    throw new Error('JavaScript minification returned no output.');
}

function minifyStyles(source) {
    const result = new CleanCSS({ level: 1 }).minify(source);
    if (result.errors.length) throw new Error(result.errors.join('\n'));
    return result.styles;
}

async function minifyMarkup(source) {
    return minifyHtml(source, {
        caseSensitive: true,
        collapseWhitespace: true,
        conservativeCollapse: true,
        keepClosingSlash: true,
        minifyCSS: minifyStyles,
        minifyJS: minifyScript,
        removeComments: true,
        removeOptionalTags: false
    });
}

async function transformDirectory(directory) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        const filename = path.join(directory, entry.name);
        if (entry.isDirectory()) {
            await transformDirectory(filename);
            continue;
        }
        const extension = path.extname(entry.name).toLowerCase();
        if (!['.html', '.css', '.js', '.mjs'].includes(extension)) continue;
        if ((extension === '.js' || extension === '.mjs') && entry.name.endsWith('.min.js')) continue;
        const source = fs.readFileSync(filename, 'utf8');
        const output = extension === '.html'
            ? await minifyMarkup(source)
            : extension === '.css'
                ? minifyStyles(source)
                : await minifyScript(source);
        fs.writeFileSync(filename, output.trimEnd());
    }
}

async function build() {
    fs.rmSync(distRoot, { recursive: true, force: true });
    fs.mkdirSync(clientRoot, { recursive: true });
    fs.mkdirSync(serverRoot, { recursive: true });

    for (const entry of fs.readdirSync(projectRoot, { withFileTypes: true })) {
        if (!entry.isFile() || !isPublicFile(entry.name)) continue;
        fs.copyFileSync(path.join(projectRoot, entry.name), path.join(clientRoot, entry.name));
    }

    for (const directory of assetDirectories) {
        const source = path.join(projectRoot, directory);
        if (fs.existsSync(source)) {
            fs.cpSync(source, path.join(clientRoot, directory), { recursive: true });
        }
    }

    await transformDirectory(clientRoot);

    const notFoundPath = path.join(clientRoot, '404.html');
    fs.writeFileSync(notFoundPath, fs.readFileSync(notFoundPath, 'utf8').replace('<base href="/Alternanza-Scuola-Lavoro/">', '<base href="/">'));

    const worker = `const securityHeaders = {
    'Content-Security-Policy': "frame-ancestors 'none'",
    'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
    'Permissions-Policy': 'geolocation=(), payment=(), usb=()',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'X-Permitted-Cross-Domain-Policies': 'none'
};

function secure(response, isHttps) {
    const headers = new Headers(response.headers);
    for (const [name, value] of Object.entries(securityHeaders)) headers.set(name, value);
    if (isHttps) headers.set('Strict-Transport-Security', 'max-age=31536000');
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export default {
    async fetch(request, env) {
        const isHttps = new URL(request.url).protocol === 'https:';
        let response = await env.ASSETS.fetch(request);
        if (response.status !== 404) return secure(response, isHttps);

        const url = new URL(request.url);
        if (!url.pathname.endsWith('/') && !url.pathname.split('/').pop().includes('.')) {
            url.pathname += '.html';
            response = await env.ASSETS.fetch(new Request(url, request));
            if (response.status !== 404) return secure(response, isHttps);
        }

        url.pathname = '/404.html';
        response = await env.ASSETS.fetch(new Request(url, request));
        return secure(new Response(response.body, { status: 404, headers: response.headers }), isHttps);
    }
};
`;

    fs.writeFileSync(path.join(serverRoot, 'index.js'), worker);
    console.log('Static Sites build complete.');
}

build().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
