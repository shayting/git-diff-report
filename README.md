# git-diff-report

用本機 Git 比對兩個 commit，透過 `@pierre/diffs` 產生含語法高亮與左右對照的單一 HTML 報告。

## 安裝

需要 Node.js 24 或更新版本，以及已安裝的 Git。解壓縮後，在專案目錄執行：

```sh
npm ci
npm run build
npm link
```

## 使用

在要比對的 Git 專案內執行：

```sh
git-diff-report HEAD~1 HEAD
```

第一個參數是 Before，第二個是 After。可以使用 commit SHA、tag 或分支名稱。報告會輸出到目前目錄的 `git-diff-report.html`。同名檔案已存在時會保留原檔。

使用支援宣告式 Shadow DOM 的現代瀏覽器開啟報告。報告的 HTML 與樣式都在同一個檔案內，並包含變更中的原始碼。
