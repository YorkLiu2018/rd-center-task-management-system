declare const __APP_VERSION__: string | undefined;

/** 当前系统版本：构建时从仓库根目录 VERSION 文件注入（与后端 /api/system/contact 与安装包版本一致）。 */
export const APP_VERSION =
  typeof __APP_VERSION__ === 'string' && __APP_VERSION__.trim() ? __APP_VERSION__.trim() : '0.0.0';
