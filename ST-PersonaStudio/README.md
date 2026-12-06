# 人设工坊 Persona Studio v0.1.0

基础版：独立生成 Char 角色卡或 User 人设。默认不读取当前 Char、当前 User、聊天记录或世界书。可分别开启当前 Char、当前 User、指定世界书参考。只参考选中的资料，不自动保存或绑定 Persona、角色卡、世界书。复用酒馆当前 API，不保存密钥，不切换正文模型。

- 自由/定向生成：不填写要求即可随机生成；填写姓名、题材、锁定要求即可定向生成。
- 选择栏目、目标篇幅；Char 可选场景、开场白、对话示例。
- 结果可编辑、复制、导出 TXT；Char 支持 Character Card V2 JSON 手动导入。
- 世界书基础版支持单本、已启用条目；超过 40000 字拒绝请求，不静默截断。尚无逐条选择器、PNG、内嵌世界书、自动绑定、独立模型列表或高级生成模板。
- 使用酒馆 generateRaw；本插件不传入聊天历史，但宿主及其他扩展可能存在全局请求修改钩子。模型输出内容仍须核对。
- 模型返回错误格式时保留原始响应，避免悄悄覆盖已有结果。不自动重复调用。
- 初版未在手机酒馆实际联调。

## 安装
本目录位于 ST-LiteMemory 的 persona-generator 分支，主分支保持原总结插件不变。只将 ST-PersonaStudio 整个目录复制到 SillyTavern/data/<用户>/extensions/ 或 public/scripts/extensions/third-party/ 后刷新。不要把此分支直接覆盖已有 LiteMemory。需要直接 Git URL 安装且与 LiteMemory 并存时，应建立独立仓库，将本目录内文件放到仓库根目录。

## 参考
架构调研参考 https://github.com/puppyyoho/gaga-persona-generator (v0.10.11，CC BY-NC-SA 4.0)。本基础版采用独立编写的实现，未复制其代码、素材或提示词。
宿主接口 https://docs.sillytavern.app/for-contributors/writing-extensions/
