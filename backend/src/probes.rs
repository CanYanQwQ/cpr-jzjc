//! Text probes use complete responses and never execute generated content.
use serde::Deserialize;

pub const CANDY_OUTPUT_LIMIT: usize = 8192;
pub const PELICAN_OUTPUT_LIMIT: usize = 65536;
pub const CANDY_PROMPT: &str = "不透明黑袋中有苹果、桃子、西瓜三种口味的糖果，形状可用手摸出，分别是圆形和五角星形。圆形糖果：苹果7颗、桃子9颗、西瓜8颗；五角星糖果：苹果7颗、桃子6颗、西瓜4颗。看不见口味，但可以先按触摸到的形状选择各取多少颗。至少总共取多少颗，才能保证取得‘圆形苹果+五角星桃子’或‘圆形桃子+五角星苹果’中的任意一对？只输出一个简短JSON对象：{\"answer\":整数,\"reason\":\"简短说明\"}，不要Markdown或其他文字。";
pub const PELICAN_PROMPT: &str = "创建一个 HTML，内容是 SVG 绘制一个鹈鹕骑自行车的 2D 动画，你不需要任何测试\n只输出完整的纯 HTML，不要 Markdown 代码围栏或解释。动画使用 CSS/SVG 声明式动画；不要 JavaScript、事件处理脚本、iframe、外部资源或网络请求。";

/// Deserialize directly into a struct so duplicate answer keys are rejected.
/// Requiring the whole response to be one JSON object also rejects a narrative
/// containing an answer, several candidate answers, and substring matches.
pub fn candy_answer(text: &str) -> Result<i64, String> {
    #[derive(Deserialize)]
    #[serde(deny_unknown_fields)]
    struct Answer {
        answer: i64,
        #[serde(default)]
        reason: Option<String>,
    }
    if text.len() > CANDY_OUTPUT_LIMIT {
        return Err("糖果回答超过 8KB 上限".into());
    }
    let answer: Answer = serde_json::from_str(text.trim())
        .map_err(|_| "糖果回答须为唯一 JSON 对象，answer 必须是整数".to_string())?;
    let _ = answer.reason;
    Ok(answer.answer)
}

pub fn pelican_html(text: &str) -> Result<String, String> {
    if text.len() > PELICAN_OUTPUT_LIMIT {
        return Err("鹈鹕 HTML 超过 64KB 上限".into());
    }
    let html = text.trim();
    let lower = html.to_ascii_lowercase();
    if html.is_empty()
        || html.contains("```")
        || !(lower.starts_with("<!doctype html") || lower.starts_with("<html"))
        || !lower.ends_with("</html>")
    {
        return Err("未收到完整纯 HTML，请重新生成".into());
    }
    // HTML remains inert data here; the frontend renders only in its isolated
    // preview with scripts and outbound resources blocked.
    Ok(html.into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn candy_requires_one_unambiguous_integer_answer() {
        assert_eq!(
            candy_answer(r#"{"answer":21,"reason":"保证配对"}"#).unwrap(),
            21
        );
        assert_eq!(candy_answer(r#"{"answer":121}"#).unwrap(), 121);
        assert_eq!(
            candy_answer(r#"{"answer":20,"reason":"文本里有21"}"#).unwrap(),
            20
        );
        for text in [
            "",
            "答案是21",
            r#"{"reason":"21"}"#,
            r#"{"answer":"21"}"#,
            r#"{"answer":21.0}"#,
            r#"{"answer":true}"#,
            r#"{"answer":21,"answer":20}"#,
            r#"{"answer":21}{"answer":20}"#,
            r#"{"answer":21,"refusal":"拒绝"}"#,
            r#"{"answer":21"#,
        ] {
            assert!(candy_answer(text).is_err(), "{text}");
        }
    }

    #[test]
    fn pelican_keeps_only_bounded_complete_html_data() {
        let html = "<html><svg></svg></html>";
        assert_eq!(pelican_html(html).unwrap(), html);
        assert!(pelican_html("<html><svg>").is_err());
        assert!(pelican_html("```html\n<html></html>\n```").is_err());
        assert!(pelican_html(&format!("<html>{}</html>", " ".repeat(65536))).is_err());
    }
}
