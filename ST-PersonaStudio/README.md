# 人设工坊 Persona Studio v0.2.0

简化版：选择 Char / User，输入自然语言需求，一键生成完整中文 YAML 人设。无需勾选大量栏目，由模型按题材和人物需要组织结构。支持直接编辑、继续完善、撤销上一版和粘贴已有设定润色。支持复制、TXT 导出及 Char Card V2 JSON 导出（人设写入 description，其他卡片字段可手动填写）。

默认不读取当前角色、当前 User、世界书或聊天历史。可在折叠的参考资料区单独开启前三项；参考不等于自动绑定，不自动覆盖已有角色。世界书支持单本，超过40000字拒绝请求，不静默截断。使用酒馆当前 generateRaw API；其他扩展的全局请求钩子可能影响实际请求。模型返回的 YAML 尚未进行完整语法校验，结果需确认。不会自动重试。编辑和撤销状态在当前页面内存中，请在刷新前复制或导出。

安装：本目录位于 ST-LiteMemory 的 persona-generator 分支。只将 ST-PersonaStudio 目录复制到酒馆扩展目录，不能将整条分支安装覆盖 LiteMemory。独立 Git 安装需新仓库及根目录发布。

架构参考公开项目 https://github.com/puppyyoho/gaga-persona-generator 。参考用户提供的 Persona Weaver 备份中所体现的自适应栏目和增量完善思路；此处使用独立编写提示词及代码，不包含该备份、历史人设或其原始提示词。

测试：node test.mjs。手机实机、API、输出质量及导入尚未验证。
