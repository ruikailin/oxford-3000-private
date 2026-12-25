# The Oxford 3000 Words — Private Source Backup (v6)

**私人仓库。不要启用公开 GitHub Pages，不要将仓库更改为 Public。**

这里保存的是已确认的版本 6 全部网站源文件，12,076 个文件、2,980 个独立单词网页。目前两个完整学习样板为 change 和 remember；其他词条可继续补充。

## 本地恢复为独立文件夹

1. 使用 GitHub Desktop 将本私人仓库 **Clone** 到电脑。打开仓库所在文件夹。
2. 在该文件夹打开终端，运行 `python3 restore-source.py`（Windows 也可使用 `py restore-source.py`）。脚本核对两个压缩文件的 SHA-256 并安全解压到独立的 HTML、data、assets、words 和 downloads 文件夹；如果文件冲突，会停止而不会覆盖。它不会自动提交、推送、公开网站或更改权限。
3. 回到 GitHub Desktop，审核文件变化后 **Commit to main**，然后 **Push origin**。仓库保持 Private。
4. 如需以后单独编辑某个词，例如 `words/c/change/index.html`，可直接编辑该文件及同一词条文件夹中的素材。

备份由以下两部分组成，已核对 Git blob 校验值：

| 文件 | 大小（bytes） |
| --- | ---: |
| oxford-v6-source.part1 | 14,669,066 |
| oxford-v6-source.part2 | 14,669,065 |

合并后的 ZIP SHA-256：`ed04ecf2c783f777d8f892697ce87ee3dfa43c2dbc29ac1f5bf2de0ca467e0c7`。恢复时网站原始 README 保存为 `SITE_README.md`，保留本恢复说明。

在线学习仍使用原来仅限私人访问的 [The Oxford 3000 Words](https://oxford-3000-words.woodycomet512.chatgpt.site)。本 GitHub 仓库仅作私有备份与源文件管理，不包含个人学习历史，不启用网站公开发布。
