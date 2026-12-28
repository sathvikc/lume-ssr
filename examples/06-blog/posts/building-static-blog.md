---
title: Building a Static Blog
date: 2025-01-25
author: John Doe
tags: blog, static-site, markdown
---

# Building a static blog

This example reads local Markdown posts and creates a separate HTML file for each. The layout and navigation are shared across pages.

## Write a post

Add a Markdown file to the posts folder. Include a title, date, author and tags in its frontmatter.

## Render the page

The generator reads each file, converts the Markdown to HTML, then passes the result to a layout component. The title is ordinary text; the converted article is already HTML. Both blog generators pass the trusted local article HTML through `dangerouslySetInnerHTML`. The layout’s `raw()` call is for its own literal CSS, not the article.

The small parser in this demo is not a sanitizer. Do not use it for posts supplied by visitors. A real Markdown site should use a full Markdown parser and sanitize any untrusted HTML before trusting it.

## Build

Run npm run build:examples from the repository root. The generated blog is in dist/06-blog/. Serve the directory with a static file server.

Pages can be read without JavaScript. The tradeoff is that you must rebuild when a post changes.
