"""Optional offline GGUF worker. The parent passes only allowlisted aggregates."""

import json
import math
import sys

# Limit the model to two pieces of prose. Only the application presents figures.
KOREAN_GRAMMAR = r"""
root ::= "{" ws "\"meaning\"" ws ":" ws sentence ws "," ws "\"next\"" ws ":" ws sentence ws "}"
sentence ::= "\"" [가-힣] [가-힣 ,]* "." "\""
ws ::= [ \t\n]*
"""

KOREAN_PROMPT = """당신은 한국어 편집자입니다. 확인된 관찰과 다음 행동을 각각 쉽고 간단한 한국어 한 문장으로 다듬으세요.
meaning에는 관찰한 사실만 평서문으로 적으세요. next에는 사용자가 할 일만 권유문으로 적으세요. 서로 바꾸거나 새로운 내용을 추가하지 마세요.
출력 예시
{"meaning":"오전보다 오후에 처리한 주문이 많았습니다.","next":"오후의 주문 처리 기록을 비교해 보세요."}"""


def _daypart(hour):
    if hour < 6:
        return "새벽"
    if hour < 12:
        return "오전"
    if hour < 18:
        return "오후"
    return "저녁"


def _capacity(facts, streams):
    rates = streams or [facts]
    peak = max(item["peak"] for item in rates)
    if peak > facts["limit"]:
        return (
            "최대 전송률이 입력된 계약 속도보다 높습니다.",
            "계약 속도와 전송률 단위를 먼저 대조하세요.",
        )
    threshold = facts["limit"] * facts["target"] / 100
    p95 = max(item["p95"] for item in rates)
    if p95 >= threshold or math.isclose(
        p95, threshold, rel_tol=8 * sys.float_info.epsilon
    ):
        if any(item.get("repeated") for item in rates):
            return (
                "회선 부하가 여러 날 같은 시간대에 목표치를 넘었습니다.",
                "대용량 전송을 다른 시간대로 옮긴 뒤 부하를 다시 측정하세요.",
            )
        return (
            "회선의 상위 부하가 목표치에 도달했습니다.",
            "큰 파일 전송을 여러 시간대로 나눈 뒤 다시 측정하세요.",
        )
    if peak >= threshold or math.isclose(
        peak, threshold, rel_tol=8 * sys.float_info.epsilon
    ):
        return (
            "평소 부하는 목표치보다 낮지만 순간 최대 부하는 목표치에 도달했습니다.",
            "당시 업무 지연 기록을 확인하세요.",
        )
    return (
        "이번 관측에서는 최대 전송률도 목표치보다 낮았습니다.",
        "다음 기간에 같은 조건으로 비교하세요.",
    )


def korean_context(facts):
    """Express computed relations locally. Do not ask a small model to do arithmetic."""
    streams = [facts[key] for key in ("rx", "tx") if key in facts]
    issues = set(facts.get("issues", []))
    selected = facts.get("selected", facts)
    if "peerInvalid" in issues:
        return (
            "반대 방향의 전송률을 비교할 수 없었습니다.",
            "수신과 송신 열의 단위와 누락값을 확인하세요.",
        )
    if (
        facts.get("missing")
        or facts.get("duplicates")
        or selected.get("bad")
        or any(s.get("bad") for s in streams)
    ):
        problems = []
        if facts.get("missing"):
            problems.append("빈칸")
        if facts.get("duplicates"):
            problems.append("중복 행")
        if selected.get("bad") or any(s.get("bad") for s in streams):
            problems.append("형식 오류")
        return ", ".join(
            problems
        ) + " 항목이 발견됐습니다.", "원본 파일에서 해당 행을 대조하세요."
    if (
        facts.get("excluded")
        or any(s.get("excluded") for s in streams)
        or "invalidNumbers" in issues
    ):
        return (
            "계산에서 제외된 관측값이 있습니다.",
            "제외된 기록이 한쪽에 몰렸는지 원본과 대조하세요.",
        )
    if "spacing" in issues:
        return (
            "측정 간격이나 순서가 일정하지 않습니다.",
            "시각 순서와 수집 간격을 확인하세요.",
        )
    if facts.get("count", facts.get("n", 10)) < 10 or "small" in issues:
        return (
            "관측값이 적어 결과를 일반화하기 어렵습니다.",
            "다른 기간에도 같은 양상이 있는지 확인하세요.",
        )
    method = facts["method"]
    if method == "trafficProfile":
        observations = []
        for key, direction in (("rx", "수신"), ("tx", "송신")):
            if "peakMeanHour" in facts.get(key, {}):
                part = _daypart(facts[key]["peakMeanHour"])
                observations.append(f"{direction} 평균은 {part}에")
        if observations:
            return ", ".join(
                observations
            ) + " 가장 높았습니다.", "해당 시간대의 예약 전송 일정을 확인하세요."
        return (
            "전송률만으로 혼잡 여부를 판단하기 어렵습니다.",
            "계약 속도와 사용률 목표를 확인하세요.",
        )
    if method == "capacity":
        return _capacity(facts, streams)
    if method in ("profile", "summary"):
        if "median" not in selected or "mean" not in selected:
            return "대표값을 비교할 수 없습니다.", "분석할 열과 숫자 형식을 확인하세요."
        if "min" in selected and selected["min"] == selected.get("max"):
            return "유효한 값이 모두 같습니다.", "측정 단위와 기록 방식을 확인하세요."
        if math.isclose(selected["mean"], selected["median"], rel_tol=1e-10):
            return (
                "평균과 중앙값이 거의 같습니다.",
                "분포에서 값들이 어느 구간에 모이는지 확인하세요.",
            )
        relation = "높습니다" if selected["mean"] > selected["median"] else "낮습니다"
        check = (
            "다른 값과 차이가 큰 기록을 찾아 원본과 비교하세요."
            if selected.get("outliers")
            else "분포에서 유난히 크거나 작은 값이 있는지 확인하세요."
        )
        return f"평균이 중앙값보다 {relation}", check
    if method in ("correlation", "regression"):
        slope = facts.get("r" if method == "correlation" else "slope")
        if not slope:
            return (
                "뚜렷한 직선 관계가 확인되지 않았습니다.",
                "산점도에서 곡선 형태가 있는지 확인하세요.",
            )
        trend = "함께 커지는" if slope > 0 else "반대 방향으로 움직이는"
        return (
            f"표본에서 두 값은 {trend} 경향이 있습니다.",
            "산점도에서 일부 점의 영향을 확인하세요.",
        )
    if method == "anova":
        return (
            "그룹 전체를 비교한 결과만으로 어느 그룹이 다른지 알 수 없습니다.",
            "그룹별 표본 수와 평균을 비교하세요.",
        )
    if "low" in facts and "high" in facts and facts["low"] <= 0 <= facts["high"]:
        return "평균 차이의 방향이 뚜렷하지 않습니다.", "표본을 늘려 비교하세요."
    return "평균 차이의 추정 범위가 계산되었습니다.", "업무상 중요한 차이와 비교하세요."


def smart_grammar(statements, ko):
    # Choose a verbatim verified finding. Only the suggested check is free prose.
    choices = " | ".join(json.dumps(s, ensure_ascii=False) for s in statements)
    letters = "가-힣" if ko else "a-zA-Z"
    return (
        r'root ::= "{\"meaning\":\"" choice "\",\"next\":\"" suggestion ".\"}"'
        + f"\nchoice ::= {choices}\n"
        + f"suggestion ::= [{letters}] [{letters} ,]*\n"
    )


def generate(model, payload, grammar=None):
    if payload["facts"]["method"] == "smart":
        ko = payload["language"] == "ko"
        instructions = (
            "한국어 데이터 분석가로서 관찰을 종합해 가장 중요한 사실과 다음 점검을 골라 주세요. "
            "meaning에 가장 중요한 관찰 하나를 그대로 복사하고 next에는 지금 직접 할 수 있는 점검을 짧은 권유문 한 문장으로 쓰세요. "
            "자료 오류가 있으면 먼저 짚으세요. 관찰에 없는 수치나 원인, 예측과 구매 판단을 덧붙이지 마세요."
            if ko
            else "Select the most actionable observation verbatim. "
            "Prioritize data limitations. Return JSON with exactly two short sentences: "
            "meaning for the observation and next for one concrete check. "
            "No numbers, predictions, causes, code or purchases."
        )
        content = "\n".join(payload["facts"]["observations"])
        options = {"grammar": grammar}
    elif payload["language"] == "ko":
        instructions = KOREAN_PROMPT
        observation, action = korean_context(payload["facts"])
        content = f"관찰한 사실: {observation}\n다음 행동: {action}"
        options = {"grammar": grammar}
    else:
        instructions = (
            "Answer in English for a nontechnical reader. Use only the supplied observations. "
            "Return a JSON object containing exactly two short strings. "
            "meaning: explain one pattern or limitation in everyday words. "
            "next: suggest one concrete check the reader can perform. "
            "Do not repeat numbers, digits, column names, code, markup or links. "
            "Do not guess causes, domain, units, prices or trends. Do not recommend purchases. "
            "When data are missing or samples are few, focus on checking data. "
            "For trafficProfile there is no known capacity or threshold. For capacity, "
            "consider both directions in Mbps separately. Never add their rates."
        )
        content = json.dumps(payload["facts"], allow_nan=False)
        options = {"response_format": {"type": "json_object"}}
    response = model.create_chat_completion(
        messages=[
            {"role": "system", "content": instructions},
            {"role": "user", "content": content},
        ],
        temperature=0,
        max_tokens=180,
        **options,
    )
    return response["choices"][0]["message"]["content"]


if __name__ == "__main__":
    from llama_cpp import Llama, LlamaGrammar

    data = json.load(sys.stdin.buffer)
    ko = data["language"] == "ko"
    grammar = None
    if data["facts"]["method"] == "smart":
        grammar = LlamaGrammar.from_string(
            smart_grammar(data["facts"]["observations"], ko), verbose=False
        )
    elif ko:
        grammar = LlamaGrammar.from_string(KOREAN_GRAMMAR, verbose=False)
    llm = Llama(model_path=sys.argv[1], n_ctx=2048, n_threads=3, verbose=False)
    sys.stdout.buffer.write(generate(llm, data, grammar).encode("utf-8"))
