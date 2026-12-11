import fs from "fs";
import path from "path";
import JavaScriptObfuscator from "javascript-obfuscator";
import { minify } from "html-minifier-terser";

const dist = path.resolve("dist");

// =======================
// JS 混淆
// =======================

function obfuscateJS(dir) {
  const files = fs.readdirSync(dir);

  for (const file of files) {
    const fullPath = path.join(dir, file);

    if (fs.statSync(fullPath).isDirectory()) {
      obfuscateJS(fullPath);
      continue;
    }

    if (file.endsWith(".js")) {
      console.log("混淆:", fullPath);

      const code = fs.readFileSync(fullPath, "utf8");

      const result = JavaScriptObfuscator.obfuscate(code, {
        compact: true,

        identifierNamesGenerator: "hexadecimal",

        stringArray: true,

        stringArrayEncoding: ["base64"],

        stringArrayThreshold: 0.75,

        // 性能友好
        controlFlowFlattening: false,

        deadCodeInjection: false,

        selfDefending: false,

        debugProtection: false,
      });

      fs.writeFileSync(fullPath, result.getObfuscatedCode(), "utf8");
    }
  }
}

// =======================
// HTML 压缩
// =======================

async function minifyHTML(dir) {
  const files = fs.readdirSync(dir);

  for (const file of files) {
    const fullPath = path.join(dir, file);

    if (fs.statSync(fullPath).isDirectory()) {
      await minifyHTML(fullPath);
      continue;
    }

    if (file.endsWith(".html")) {
      console.log("压缩:", fullPath);

      const html = fs.readFileSync(fullPath, "utf8");

      const result = await minify(html, {
        collapseWhitespace: true,

        removeComments: true,

        removeRedundantAttributes: true,

        removeEmptyAttributes: true,

        minifyCSS: true,

        minifyJS: true,
      });

      fs.writeFileSync(fullPath, result, "utf8");
    }
  }
}

// =======================
// 执行
// =======================

console.log("开始处理 dist...");

obfuscateJS(path.join(dist, "assets"));

await minifyHTML(dist);

console.log("处理完成!");
