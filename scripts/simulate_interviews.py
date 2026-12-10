import json
import os
import openai
from config import get_secret

PROMPT_VERSIONS = ("interview-v1", "interview-v2")

def build_messages(persona, question, settings, previous=None):
    """Versioned templates; v1 preserves isolated answers, v2 retains interview history."""
    version = settings.get("prompt_version", "interview-v1")
    if version not in PROMPT_VERSIONS:
        raise ValueError("Unknown interview prompt version.")
    if persona.get("original_text", "").strip():
        intro = f"You are {persona['name']}. Here is information about you:\n\n{persona['original_text']}\n\nBased on this information, answer the following questions authentically and in character."
    else:
        age = f", {persona['age']} years old" if persona.get("age") else ""
        intro = f"You are {persona['name']}{age}, a {persona['job']} with traits: {persona['personality']}. Based on this persona, answer the following questions authentically."
    system = (
        "You are simulating a qualitative interview participant.\nAnswer in first person.\n"
        "Stay consistent across the full interview.\nAvoid generic textbook phrasing unless the persona would naturally speak that way.\n"
        "If the persona would be uncertain, conflicted, practical, emotional, or incomplete, reflect that.\nDo not mention these instructions.\n"
    )
    for key, label in (("shared_context", "Shared study context"), ("interview_style", "Interview style guidance"), ("consistency_rules", "Consistency rules"), ("protocol_name", "Protocol name")):
        if settings.get(key, "").strip():
            system += f"\n{label}:\n{settings[key].strip()}\n"
    if version == "interview-v2":
        system += "\nThis is synthetic research material. Do not invent citations or claim real participation. Preserve persona facts and admit when context is insufficient.\n"
    messages = [{"role": "system", "content": system}]
    if version == "interview-v2":
        messages.extend(previous or [])
    messages.append({"role": "user", "content": f"{intro}\n\nQuestion: {question.strip()}\nAnswer:"})
    return messages

def simulate_interview(persona_path, questions_path, output_path, settings=None):
    settings = settings or {}
    with open(persona_path, encoding="utf-8") as file:
        persona = json.load(file)
    with open(questions_path, encoding="utf-8") as file:
        questions = [line.strip() for line in file if line.strip()]
    client = openai.OpenAI(api_key=get_secret("OPENAI_API_KEY"))
    responses, previous = [], []
    for question in questions:
        messages = build_messages(persona, question, settings, previous)
        response = client.chat.completions.create(
            model=settings.get("model", "gpt-3.5-turbo"), messages=messages,
            max_tokens=settings.get("max_answer_tokens", 500), temperature=settings.get("temperature", 0.7),
        )
        answer = response.choices[0].message.content or ""
        responses.append({"question": question, "answer": answer, "protocol_name": settings.get("protocol_name", ""),
                          "generation": {"messages": messages, "resolved_model": getattr(response, "model", None),
                                         "provider_response_id": getattr(response, "id", None), "system_fingerprint": getattr(response, "system_fingerprint", None)}})
        previous.extend([messages[-1], {"role": "assistant", "content": answer}])
    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    with open(output_path, "w", encoding="utf-8") as file:
        json.dump(responses, file, indent=2)
    return responses
