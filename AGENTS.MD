# 项目开发约定

## 项目结构

- `src/tools/` 是 Cesium 工具实现；`src/core/`、`src/react/`、`src/vue/` 是对外入口。新增能力时检查对应导出、类型声明与资源清理。
- `playground/` 是本地联调界面，不进入 npm 包。样例数据放在 `public/resources/`，不要把大型或私有数据提交到仓库。
- 保持核心工具与 UI 框架解耦。React、Vue 入口只做适配，不在核心实现中引入框架依赖。

## 代码规范

- TypeScript、TSX 和 CSS 遵循仓库的 `.prettierrc` 及 ESLint 规则；只格式化本次修改的文件，避免无关的全文件改动。
- CSS 每个选择器及声明块正常换行，每条属性独占一行并保持 4 空格缩进；媒体查询内的规则也按层级换行。不要将整段 CSS 压缩成一行或手工写成压缩格式。
- 工具应有明确的激活、停用和清理行为。移除自己创建的 Cesium 实体、primitive、事件监听器和 Worker，避免重复激活造成叠加。
- 涉及测量和空间分析时，明确坐标系、单位、地形或模型数据来源，以及结果的精度边界。不要把渲染效果当作分析结果。
- 不覆盖或顺带整理用户未要求修改的文件；开始编辑前查看 `git status`，保留已有改动。

## 验证

- 库代码修改后按影响范围运行 `npm run typecheck`、`npm test` 和 `npm run build`；仅修改 playground 时优先运行 `npm run typecheck:playground` 并在浏览器中检查交互。
- `npm run lint` 可检查 TypeScript/TSX。项目当前未提供 Prettier 脚本；可用项目已安装的 Prettier 对修改文件执行格式化或检查，并报告实际运行的命令。
- 如果检查被现有配置或环境问题阻断，报告具体错误，不把它写成通过。
- Cesium 画布交互、测量显示和图层清理需要在 `npm run dev` 的 playground 中实际验证；纯逻辑可用单元测试验证。

## 交付说明

- 说明改动位置、用户可见的变化、已运行的验证，以及未验证或已知限制。
