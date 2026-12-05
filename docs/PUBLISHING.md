# 发布到 GitHub

仓库里的 git 历史是从上游浅克隆来的，`origin` 目前指向原项目。发布前把它换成你自己的仓库。

## 1. 建仓库

在 GitHub 新建一个空仓库（不要勾选 README、.gitignore、License），例如 `huaci-sujie`。

## 2. 替换 remote

```bash
# 确认没有把自己的 API Key 提交进去
git status
grep -R "sk-" --exclude-dir=.git .   # 应该没有结果

# 把 origin 换成你的仓库
git remote remove origin
git remote add origin https://github.com/<你的用户名>/huaci-sujie.git

# 首次提交（当前 clone 只有一个上游 commit，这里重新开一个干净的初始提交）
git add .
git commit -m "chore: prepare open source release v1.5.0"
git branch -M main
git push -u origin main
```

> 如果你希望保留上游的提交历史，可以只 `git add . && git commit` 后直接 push；README 里已经保留了原项目署名。

## 3. 打 tag 生成安装包

```bash
git tag v1.5.0
git push origin v1.5.0
```

`.github/workflows/release.yml` 会自动跑检查、打 zip，并创建 GitHub Release。zip 里包含加载扩展所需的全部文件。

> 如果 push 时提示 `refusing to allow an OAuth App to create or update workflow`，说明 `gh` 的 token 缺少 `workflow` scope。先运行：
>
> ```bash
> gh auth refresh -h github.com -s workflow
> ```
>
> 完成浏览器授权后，再 `git add .github/workflows && git commit -m "ci: add workflows" && git push`。
>
> 当前仓库是通过 `gh` 的 OAuth token 推送的，首次推送时跳过了 workflow 文件；补授权后把它们加回去即可。

## 4. 发布前检查

- [ ] `npm run check` 通过
- [ ] 没有提交 API Key、个人路径、测试 profile
- [ ] README 截图是最新界面
- [ ] `manifest.json` 和 `package.json` 版本一致
- [ ] 在干净的浏览器 profile 里用「加载已解压」装一次，填 Key 实测
- [ ] 仓库 About 填一句简介，加 topics：`browser-extension` `edge-extension` `ai` `deepseek`

## 5. 以后发版

1. 改 `manifest.json` 和 `package.json` 的版本号
2. 更新 `CHANGELOG.md`
3. `npm run check`
4. commit、push
5. `git tag vX.Y.Z && git push origin vX.Y.Z`
