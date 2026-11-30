# 验收清单（TermMoor 0.9.1）

在 VSCodium 中安装/加载本扩展后，按下列顺序逐项验收。除特别说明外，每项
都应在中文和英文界面各走一遍；提示文案以当前 `vscode.env.language` 为准。

前置条件：

- 打开一个包含中文目录/文件名的单根或多根工作区。
- 再准备一个嵌套工作区（工程目录位于另一个已打开的工作区目录之内），用于
  第 7 节。
- 准备一个含多行文本的剪贴板内容。
- 不要求安装 Agent；不检测或启动 Agent 身份/运行时，面板底部变更列表只检测工作区文件变化，与是否运行 Agent 无关。

0.9.1 的验收重点：面板内（webview）功能保留，视图标题与命令/菜单贡献收敛到
最小集合。

## 1. 启动与终端

- [ ] 打开侧边栏：立即出现普通 shell（Windows 为 PowerShell，其它平台为
      登录 shell），工作目录为工作区根目录，不自动进入任何 TUI。
- [ ] 视图内没有自绘标题栏；终端从视图顶部开始，占据全部可用高度。
- [ ] 视图标题栏不贡献任何 TermMoor 操作；新建终端使用标签条的 `＋`。
- [ ] 命令面板中 `TermMoor: New Terminal` 能新开一个 shell，且不会留下旧
      PTY；`TermMoor: Open TermMoor` / `Open in Secondary Side Bar` 能打开视图。
- [ ] 关闭再打开侧边栏后能重新启动 shell；关闭时旧 PTY 被停止。
- [ ] 终端输出超过一屏后，鼠标滚轮可上下滚动；滚动到顶部后继续上滚不会
      带动整个侧边栏滚动。
- [ ] 在 `vim`、`less` 或 Agent TUI 等备用屏幕应用中，滚轮仍按应用自身
      的鼠标/方向键语义工作。

## 2. 路径与链接（保留）

- [ ] 在终端输出中点击普通相对路径、`path:line`、`path:line-column`、
      `path:start-end`、`#Lx-Ly`，均能在对应行打开。
- [ ] 中文路径（含中文目录和中文文件名）可点击并正确打开；CJK 文本紧邻路径、
      路径跨行折行时仍只生成一个链接。
- [ ] Windows 路径和 UNC 路径可点击。
- [ ] 点击工作区外的已存在路径时出现 “Open outside the workspace?” 二次确认；
      取消则不打开。
- [ ] 输出中的 `http(s):` / `mailto:` 链接能打开；`file:`、`command:` 和自定义
      scheme 不会交给 `openExternal`。

## 3. 编辑器 → 终端（保留）

- [ ] 编辑器有选区时按 `Ctrl+Alt+Enter`（macOS `Cmd+Alt+Enter`）或右键
      “添加到 TermMoor”：输入行出现 "代码 + 出处（如
      `src/app.ts:3-5`）"，不自动回车。
- [ ] 无选区时按同一快捷键：插入 `文件:1-行数`（未保存的缓冲区写入私有临时文件，
      输入行仍带 `文件:1-行数` 再加该临时文件路径）。
- [ ] 编辑器右键菜单只有一条 TermMoor 项（添加到 TermMoor）；没有 Insert
      Selection / File / File Content 三条旧项。
- [ ] 资源管理器右键文件或文件夹选「添加到 TermMoor」：文件引用为
      `路径:1-行数`，文件夹只有路径；多选最多 5 个，逐行一条，不自动回车；
      工作区外资源按当前终端 cwd 转成相对路径（例如 `..\outside\note.md`）。
- [ ] 命令面板中插入类 TermMoor 命令标题都是「添加到 TermMoor」（编辑器与
      资源管理器各一条，标题相同）。
- [ ] 多行粘贴不会误提交：粘贴后文本完整留在输入行，只有用户自己按 Enter
      才提交。支持 bracketed paste 的 Agent TUI 保留原有换行；普通 shell 下
      多选引用会被展平为一行空格分隔，以免误触发提交。

## 4. 已移除的命令与菜单（不得出现）

- [ ] 命令面板中不存在：`Insert Workspace Context`、`Insert Workspace
      Problems`、`Insert Git Diff`、`Open Terminal Output in Editor`、
      `Toggle Multiline Draft Input`、`Insert Selection into Terminal`、
      `Insert File into Terminal`、`Insert Folder into Terminal`、
      `Insert File Content into Terminal`、`Insert Terminal Output into
      TermMoor`、`Rename Active Terminal Tab`、`Restart Terminal`、
      `Find in Terminal`、`Close Active Terminal`。
- [ ] 资源管理器右键文件/文件夹：只有一条 TermMoor 条目（添加到 TermMoor）；
      没有 Insert Selection / Folder / File Content 等旧条目。
- [ ] VS Code 集成终端右键：没有 TermMoor 条目。
- [ ] 不再有可触发的 `Ctrl+Alt+I` 工作区上下文选择器，也没有 `Ctrl+Shift+Space`
      多行草稿输入框；面板内没有草稿按钮或输出导出按钮。
- [ ] 中文/英文界面下，上述已移除项都没有残留的本地化标题（`package.nls*.json`
      中对应 `cmd.*` 键已删除）。

## 5. 面板内功能（保留，均为 webview 交互）

- [ ] 标签条包含 `＋`：点击新开一个 shell。
- [ ] `Ctrl+1`…`Ctrl+9` 切换标签；标签名称由前台进程自动决定。
- [ ] 标签上的 `✕` 关闭该标签。关闭最后一个标签后出现全新 shell；正在运行
      工作的标签关闭前弹出确认，空闲提示符下无确认。
- [ ] 面板内 Restart（标签右键菜单或已退出遮罩上的重启按钮）可把当前标签
      换成新 shell；运行中重启有确认。
- [ ] `Ctrl+Shift+F` 在面板内打开搜索条：有匹配计数，Enter / Shift+Enter
      循环，宽字符高亮正确，`Esc` 关闭；搜索框文案也标为 `Ctrl+Shift+F`。
      普通 `Ctrl+F` 转发给终端/TUI，不被面板拦截。
- [ ] `Ctrl+Up` / `Ctrl+Down` 在命令块之间跳转。
- [ ] 后台/未聚焦命令运行超过 `longRunningThresholdSeconds` 后完成时出现提示；
      值为 `0` 时不提示。

## 6. 安全默认值

- [ ] 工作区外路径打开需二次确认（见第 2 节）。
- [ ] `package.json` 中 `capabilities.untrustedWorkspaces.supported` 为 `false`。
- [ ] 临时上下文目录位于系统临时目录，名称以 `terminal-pro-ctx-` 开头；
      POSIX 下目录权限为 `0700`、文件为 `0600`；shell 集成辅助文件位于其中的
      `integration/` 子目录。
- [ ] 扩展 dispose 后临时目录被删除；超过 24 小时的残留目录在下次启动时清理。
- [ ] 安装/替换 VSIX 不写入任何用户状态；被移除命令的旧快捷键调用只会得到
      “command not found”，不影响终端本身。

## 7. 工作区目录跳转

- [ ] 当根目录没有 `integration/`、而 `Tests/integration/` 存在时，点击
      终端输出的 `integration/`，资源管理器应定位到 `Tests/integration/`。
- [ ] 如果 `.tmp/` 里也有发布副本，仍应定位到源码目录；同优先级的候选
      应打开选择框。

## 8. 构建、测试与打包门禁

在扩展目录（不是外层嵌套工作区根目录）执行：

- [ ] `npm run build`：先 `tsc -p tsconfig.json --noEmit`，再 esbuild；退出码 0。
- [ ] `npm test`：打包全部 `test/*.test.ts` 并运行 `node --test`；全部通过，
      记录测试文件数与用例数。
- [ ] `npm run package`：先执行 build，再通过 dist 新鲜度与 PTY prebuild 检查，
      产出 `termmoor-0.9.1-win32-x64.vsix`；退出码 0。
- [ ] VSIX 内容检查：
      - 含 `extension/LICENSE.txt`、`extension/changelog.md`、`extension/readme.md`、
        `extension/package.nls.json`、`extension/package.nls.zh-cn.json`；
      - 不含 `extension/src/**`、`extension/test/**`、`extension/docs/**`；
      - 不含 `extension/dist/pi-extension/**`；
      - 含 `extension/dist/extension.js`、`extension/dist/pty/**`、
        `extension/media/webview/terminal.js`。
- [ ] 打包清单中的显式 `contributes.commands` 只有 `focus`、`openSidebar`、
      `newSession`、`sendToTerminal`、`sendResourceToTerminal`，加上打包时注入的
      Ctrl  chords 隐藏命令；`menus` 只有 `editor/context`（sendToTerminal）与
      `explorer/context`（sendResourceToTerminal）。
- [ ] 不安装 VSIX、不执行 git 操作、不改动 `node_modules`。

## 9. Agent 修改 → 原生 diff

本节检测的是**工作区文件变化**（当前工作树相对 HEAD 的差异），不是 Agent 身份或运行时；
不要求、不检测也不启动任何 Agent，任何在 TermMoor 中运行的命令都同样适用。

- [ ] 在打开的工作区中通过 TermMoor 运行一个会改动文件的命令或 Agent；文件变动后，
      面板**最下方**出现可折叠的 SCM 风格列表，汇总行显示「已更改 N 个文件 +A -D」。
- [ ] 每一行显示状态字母（`M`/`A`/`D`/`C`）、文件名、目录和该文件的 `+N -M` 统计；
      统计与 `git diff HEAD --numstat` 一致，未跟踪新文件按新增行数计 `+N`。
      删除的已跟踪文件显示 `D` 和 `-N`；重命名显示 `C` 和 `+0 -0`（紫色，区别于删除的红色）。
      中文名、含空格的文件名也能正确显示与统计（git 用 `-z` + `core.quotePath=false`
      解析，不出现八进制转义或整行丢失）。超过 20 个文件时汇总行标注「仅显示前 20 个」。
- [ ] 点击汇总行可折叠/展开列表。汇总行在布局流中占位，终端输入行始终可见；
      展开的文件列表向上浮起、不占布局高度。反复折叠/展开不改变 xterm 行列数、
      不触发 PTY resize；在 omp/opencode/claude 等全屏 Agent TUI 运行时 TUI 不闪动、
      不重绘，输入行不被遮挡。
- [ ] 点击某个文件行，VS Code 打开内置 diff：左侧 `HEAD:` 内容为该文件最近提交
      版本，右侧为当前工作区文件；未跟踪的新文件左侧为空。重命名/复制的行左侧取
      旧路径的 HEAD 内容（`headPath`），不再空白。
- [ ] 未跟踪文件的 `+N` 按文本行数计：保留中间空行、无末尾换行也正确计数，
      空文件为 0；二进制文件（含 NUL 字节）不显示虚假 `+N`。
- [ ] 下一条命令开始时，上一条命令的变更列表被清空。
- [ ] 列表只含工作区内路径；`.git`、`node_modules` 与工作区外路径被过滤。
      已删除的已跟踪文件仍保留一行并显示 `D`（HEAD 侧有内容，工作树侧为空）。
- [ ] 功能对所有在 TermMoor 中运行的 Agent/命令通用，不依赖某个 Agent 或命令结束边界。
- [ ] 文件被修改后又回退到 HEAD 时，该行消失；若它是唯一文件，整条汇总栏隐藏。
      判据始终是「当前工作树相对 HEAD 的差异」，与文件是否被 agent 写过无关。
- [ ] 暂存区改动（git add 后未提交）也计入 `+N -M`（numstat 与 HEAD 对比，而非仅工作树）。
- [ ] GUI 启动找不到 PATH 中的 git 时：依次尝试显式设置
      `agentTerminal.terminal.gitPath`、PATH、Git for Windows 注册表项、常见安装位置。
      全部失败时给出一次「git 不可用」toast 提示，而不是静默无提示。
- [ ] 点「忽略变更」× 后，长驻 agent 再改其它文件，被忽略的文件不会复活；
      新命令开始时忽略集合清空，可重新显示。
- [ ] 折叠状态按标签独立记忆：A 标签展开列表后切到 B 标签，B 默认仍是折叠。
- [ ] 单根工作区中的变更路径不带工作区目录名前缀（如 `docs/a.md`，而非
      `termmoor/docs/a.md`）。多根工作区中若传入的 rel 仍带工作区名前缀
      （`myproj/src/a.ts`），git 查询与 diff 会自动剥离该前缀，变更列表不丢失。
- [ ] 同一路径先暂存删除再重建同名文件时，按修改（M）处理而非误报 D，
      `+N -M` 仍按 HEAD↔工作树的 numstat 统计。
- [ ] 冲突态（`UU`/`AA`）按现有协议折叠为 M/A，计数仍按 numstat，不新增状态字母。

## 10. 回归项

- [ ] `state.seq` 生效：快速重启时，webview 不因迟到的旧快照回退。
- [ ] `init` 之后收到旧 `state` 不会覆盖当前标题、提示或运行状态。
- [ ] 终端 resize 的非法尺寸（NaN、过小、过大）被丢弃。
- [ ] 复制失败时回退到宿主剪贴板；宿主剪贴板也失败时给出提示。
- [ ] 视图隐藏后再显示，已有 shell 与输出保持可用（`retainContextWhenHidden`）。
