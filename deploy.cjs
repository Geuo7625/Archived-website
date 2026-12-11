const Client = require('ssh2-sftp-client');
const path = require('path');
const fs = require('fs');

const sftp = new Client();
const SERVER_HOST = process.env.DEPLOY_HOST;
const SERVER_USERNAME = process.env.DEPLOY_USERNAME;
const SERVER_PASSWORD = process.env.DEPLOY_PASSWORD;
const LOCAL_DIST = path.join(__dirname, 'dist');
const REMOTE_RELEASE = process.env.DEPLOY_REMOTE_RELEASE;

const missingSettings = [
    ['DEPLOY_HOST', SERVER_HOST],
    ['DEPLOY_USERNAME', SERVER_USERNAME],
    ['DEPLOY_PASSWORD', SERVER_PASSWORD],
    ['DEPLOY_REMOTE_RELEASE', REMOTE_RELEASE]
].filter(([, value]) => !value).map(([name]) => name);

if (missingSettings.length > 0) {
    throw new Error(`Missing deployment settings: ${missingSettings.join(', ')}`);
}

/**
 * 单行控制台刷新工具
 * \r: 光标回到行首 | \x1b[K: 清除从当前光标到行尾的内容
 */
function logProgress(text) {
    process.stdout.write(`\r\x1b[K[${SERVER_HOST}] ${text}`);
}

function logDone(text) {
    process.stdout.write(`\r\x1b[K[${SERVER_HOST}] ${text}\n`);
}

// 递归计算本地 dist 目录中的文件总数
function countLocalFiles(dir) {
    if (!fs.existsSync(dir)) return 0;
    let count = 0;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            count += countLocalFiles(fullPath);
        } else if (entry.isFile()) {
            count++;
        }
    }
    return count;
}

const totalFiles = countLocalFiles(LOCAL_DIST);
let uploadedCount = 0;

// 监听 ssh2-sftp-client 每一个文件的上传完成事件
sftp.on('upload', (info) => {
    uploadedCount++;
    const fileName = path.basename(info.source);
    logProgress(`上传 [${uploadedCount}/${totalFiles}] ${fileName}`);
});

logProgress(`连接服务器...`);

sftp.connect({
    host: SERVER_HOST,
    port: 22,
    username: SERVER_USERNAME,
    password: SERVER_PASSWORD
}).then(() => {
    logProgress(`成功，准备上传 (共 ${totalFiles} 个文件)...`);
    return sftp.uploadDir(LOCAL_DIST, REMOTE_RELEASE);
}).then(() => {
    logDone(`成功！已上传 ${uploadedCount} 个文件`);
}).catch(err => {
    logDone(`失败: ${err.message}`);
}).finally(() => {
    sftp.end();
});
