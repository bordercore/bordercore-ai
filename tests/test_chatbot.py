"""
Unit tests for the `sanitize_string` method of the ChatBot class.
"""
from unittest.mock import MagicMock, patch

import pytest

from modules.chatbot import ChatBot


def test_sanitize_string():
    """Test that `sanitize_string` correctly strips trailing punctuation and whitespace."""
    chatbot = ChatBot()
    assert chatbot.sanitize_string("foobar.") == "foobar"
    assert chatbot.sanitize_string("foobar ") == "foobar"


def test_temperature_defaults_to_model_configuration():
    """An omitted temperature remains omitted instead of becoming 0.7."""
    chatbot = ChatBot()

    assert chatbot.temperature is None
    assert chatbot.get_temperature({}) is None


def test_zero_temperature_is_preserved():
    """Zero is a valid explicit request and must not be silently rewritten."""
    chatbot = ChatBot(temperature=0)

    assert chatbot.temperature == 0
    assert chatbot.get_temperature({"temperature": 0}) == 0


@patch("modules.chatbot.OpenAI")
def test_explicit_temperature_is_forwarded_to_openai_compatible_server(openai_class):
    """Explicit presets reach the OpenAI-compatible vLLM/llama.cpp API."""
    response = []
    openai_class.return_value.chat.completions.create.return_value = response
    chatbot = ChatBot(model_name="test-model", temperature=0.2)

    assert list(chatbot.send_message_to_model_openai({})) == []

    kwargs = openai_class.return_value.chat.completions.create.call_args.kwargs
    assert kwargs["temperature"] == 0.2


@patch("modules.chatbot.OpenAI")
def test_model_default_omits_temperature_for_openai_compatible_server(openai_class):
    """Model default lets the serving engine choose its configured temperature."""
    response = []
    openai_class.return_value.chat.completions.create.return_value = response
    chatbot = ChatBot(model_name="test-model")

    assert list(chatbot.send_message_to_model_openai({})) == []

    kwargs = openai_class.return_value.chat.completions.create.call_args.kwargs
    assert "temperature" not in kwargs


@pytest.mark.parametrize("effort", [None, "low", "high", "unsupported"])
def test_compatible_endpoint_reasoning_effort_is_opt_in(effort):
    """Declared efforts reach the native API field; default/invalid are omitted."""
    metadata = {"vendor": "openai", "reasoning_efforts": ["low", "high"]}
    with patch.dict("modules.chatbot.model_info", {"inkling": metadata}):
        bot = ChatBot(model_name="inkling", reasoning_effort=effort)
        bot.send_message_to_model_openai = MagicMock(return_value=iter(()))
        original = {"extra_body": {"other_option": True}}
        bot.send_message_to_model("Hello", args=original)
        expected = {"extra_body": {"other_option": True}}
        if effort in {"low", "high"}:
            expected["reasoning_effort"] = effort
        bot.send_message_to_model_openai.assert_called_once_with(expected)
        assert original == {"extra_body": {"other_option": True}}


@pytest.mark.parametrize("thinking_on", [True, False])
def test_toggleable_compatible_model_sends_effort_only_while_thinking(thinking_on):
    """An effort alongside disabled thinking is a conflict some templates reject."""
    metadata = {
        "vendor": "openai",
        "thinking": True,
        "thinking_control": "chat_template_kwargs",
        "reasoning_efforts": ["low", "high"],
    }
    with patch.dict("modules.chatbot.model_info", {"toggleable": metadata}):
        bot = ChatBot(
            model_name="toggleable", reasoning_effort="high", enable_thinking=thinking_on
        )
        bot.send_message_to_model_openai = MagicMock(return_value=iter(()))
        bot.send_message_to_model("Hello")
        expected = {
            "extra_body": {"chat_template_kwargs": {"enable_thinking": thinking_on}}
        }
        if thinking_on:
            expected["reasoning_effort"] = "high"
        bot.send_message_to_model_openai.assert_called_once_with(expected)


def test_compatible_reasoning_metadata_reaches_model_picker():
    """Always-reasoning local models offer efforts without a misleading toggle."""
    with patch.dict("modules.chatbot.model_info", {
        "inkling": {"vendor": "openai", "reasoning_efforts": ["minimal", "low"]},
        "plain": {"vendor": "openai"},
    }):
        assert ChatBot.get_reasoning_efforts("plain") == []
        entry = ChatBot.get_personal_model_names(["inkling"])[0]
        assert entry["reasoning_efforts"] == ["minimal", "low"]
        assert not entry.get("thinking")


@patch.dict(
    "modules.chatbot.model_info",
    {
        "Qwen3.5-test-vLLM": {
            "vendor": "openai",
            "thinking_control": "chat_template_kwargs",
        }
    },
)
def test_qwen35_disables_thinking_without_modifying_prompt():
    """Qwen3.5 receives structured thinking control instead of /no_think."""
    chatbot = ChatBot(model_name="Qwen3.5-test-vLLM", enable_thinking=False)
    chatbot.send_message_to_model_openai = MagicMock(return_value=iter(()))
    messages = [{"role": "user", "content": "hey there, wassup?"}]

    list(chatbot.send_message_to_model(messages, stream=True))

    assert chatbot.context.get()[-1]["content"] == "hey there, wassup?"
    chatbot.send_message_to_model_openai.assert_called_once_with(
        {
            "extra_body": {
                "chat_template_kwargs": {"enable_thinking": False},
            }
        }
    )


@patch.dict(
    "modules.chatbot.model_info",
    {
        "Qwen3.5-test-vLLM": {
            "vendor": "openai",
            "thinking_control": "chat_template_kwargs",
        }
    },
)
def test_qwen35_enables_thinking_with_chat_template_kwargs():
    """The thinking toggle is forwarded as true for Qwen3.5 models."""
    chatbot = ChatBot(model_name="Qwen3.5-test-vLLM", enable_thinking=True)
    chatbot.send_message_to_model_openai = MagicMock(return_value=iter(()))

    list(chatbot.send_message_to_model("explain this", stream=True))

    chatbot.send_message_to_model_openai.assert_called_once_with(
        {
            "extra_body": {
                "chat_template_kwargs": {"enable_thinking": True},
            }
        }
    )


def test_init_stt_if_enabled_enabled():
    """Returns WhisperMic instance when STT is enabled."""
    instance = ChatBot()
    instance.args = {"stt": True}
    with patch.dict("sys.modules", {"whisper_mic": MagicMock(), "whisper_mic.whisper_mic": MagicMock()}) as mods:
        mock_mic_class = mods["whisper_mic.whisper_mic"].WhisperMic
        with patch("modules.chatbot.WhisperMic", mock_mic_class, create=True):
            mic = instance.init_stt_if_enabled()
            mock_mic_class.assert_called_once_with(model="small", energy=100)
            assert mic == mock_mic_class()


def test_init_stt_if_enabled_disabled():
    """Return ``None`` when STT is disabled."""
    instance = ChatBot()
    instance.args = {"stt": False}
    mic = instance.init_stt_if_enabled()
    assert mic is None


def test_get_user_input_stt_inactive_skips_on_wrong_wake_word():
    """Skips input when wake-word is incorrect and assistant mode is active."""
    instance = ChatBot()
    instance.args = {"stt": True, "assistant": True, "debug": False}
    instance.get_wake_word = MagicMock(return_value="hello")
    instance.sanitize_string = lambda s: s
    mic = MagicMock()
    mic.listen.return_value = "not hello"
    result = instance.get_user_input(mic, active=False)
    assert result is None


def test_get_user_input_keyboard_interrupt():
    """Exits the program when user sends a keyboard interrupt."""
    instance = ChatBot()
    instance.args = {"stt": False}
    with patch("builtins.input", side_effect=KeyboardInterrupt):
        with pytest.raises(SystemExit):
            mic = MagicMock()
            instance.get_user_input(mic, active=False)


def test_handle_response_inference_enabled():
    """Uses inference engine to process and print assistant response."""
    instance = ChatBot()
    instance.args = {"tts": False}
    inference = MagicMock()
    inference.context.get.return_value = ["context"]
    inference.generate.return_value = ["Hello", " world!"]
    instance.send_message_to_model = MagicMock()
    instance.speak = MagicMock()
    instance.handle_response("Hi", inference)
    inference.context.add.assert_called_once_with("Hi", True)


def test_nova_voice_does_not_use_legacy_lights_handler(chatbot):
    chatbot.args["nova_voice"] = True
    with patch("modules.chatbot.control_lights") as control:
        assert chatbot.get_message_handler("lights", "Don't turn off the lights") is None
        control.assert_not_called()


def test_handle_message_lights(chatbot):
    """Lights requests should run the tool, update message content, then call the model."""
    chatbot.get_request_type = MagicMock(return_value={"category": "lights"})
    with patch("modules.chatbot.control_lights", return_value="light-response") as mock_control:
        messages = [{"role": "user", "content": "turn on the lights"}]
        chatbot.send_message_to_model = MagicMock(return_value=["llm-response"])

        result = list(chatbot.dispatch_message(messages))

        # Tool called
        mock_control.assert_called_once()
        # Tool output fed back into the message
        assert messages[-1]["content"] == "light-response"
        # Model called with streaming path
        chatbot.send_message_to_model.assert_called_once()
        args, kwargs = chatbot.send_message_to_model.call_args
        assert args[0] is messages
        assert kwargs.get("stream") is True
        assert kwargs.get("replace_context") is True
        # Final result is the model's return value
        assert result == ["llm-response"]


def test_handle_message_music(chatbot):
    """Music requests should run the tool, update message content, then call the model."""
    chatbot.get_request_type = MagicMock(return_value={"category": "music"})
    with patch("modules.chatbot.play_music", return_value="music-response") as mock_play:
        messages = [{"role": "user", "content": "play music"}]
        chatbot.send_message_to_model = MagicMock(return_value=["llm-response"])

        result = list(chatbot.dispatch_message(messages))

        mock_play.assert_called_once()
        assert messages[-1]["content"] == "music-response"
        chatbot.send_message_to_model.assert_called_once()
        _, kwargs = chatbot.send_message_to_model.call_args
        assert kwargs.get("stream") is True
        assert kwargs.get("replace_context") is True
        assert result == ["llm-response"]


def test_handle_message_math_with_wolfram(chatbot):
    """When wolfram_alpha is enabled, math uses Wolfram and forwards result to the model."""
    chatbot.args["wolfram_alpha"] = True
    messages = [{"role": "user", "content": "what is 2+2"}]
    chatbot.send_message_to_model = MagicMock(return_value=["wolfram-llm-response"])

    with patch("modules.chatbot.WolframAlphaFunctionCall") as mock_class:
        mock_instance = mock_class.return_value
        mock_instance.run.return_value = "4"

        result = list(chatbot.dispatch_message(messages))

        mock_instance.run.assert_called_once_with("what is 2+2")
        chatbot.send_message_to_model.assert_called_once()
        _, kwargs = chatbot.send_message_to_model.call_args
        assert kwargs.get("stream") is True
        assert kwargs.get("replace_context") is True
        assert result == ["wolfram-llm-response"]


def test_handle_message_math_with_thinking_enabled(chatbot):
    """With enable_thinking True, math falls back to model (tool not used)."""
    chatbot.args["enable_thinking"] = True
    chatbot.get_request_type = MagicMock(return_value={"category": "math"})
    messages = [{"role": "user", "content": "what is 2+2"}]
    chatbot.send_message_to_model = MagicMock(return_value=["llm-response"])

    result = list(chatbot.dispatch_message(messages))

    chatbot.send_message_to_model.assert_called_once()
    _, kwargs = chatbot.send_message_to_model.call_args
    assert kwargs.get("stream") is True
    assert kwargs.get("replace_context") is True
    assert result == ["llm-response"]


def test_handle_message_default(chatbot):
    """Unknown categories go straight to the model."""
    chatbot.get_request_type = MagicMock(return_value={"category": "unknown"})
    messages = [{"role": "user", "content": "tell me a joke"}]
    chatbot.send_message_to_model = MagicMock(return_value=["default-response"])

    result = list(chatbot.dispatch_message(messages))

    chatbot.send_message_to_model.assert_called_once()
    _, kwargs = chatbot.send_message_to_model.call_args
    assert kwargs.get("stream") is True
    assert kwargs.get("replace_context") is True
    assert result == ["default-response"]


def test_handle_message_with_url(chatbot):
    """When args['url'] is set, fetched content is appended and then routed to the model."""
    chatbot.args["url"] = "http://example.com"
    with patch("modules.chatbot.get_webpage_contents", return_value="Example site") as mock_get:
        # get_request_type is ignored when url is set, but it's fine if present
        chatbot.get_request_type = MagicMock(return_value={"category": "other"})
        messages = [{"role": "user", "content": "summarize"}]
        chatbot.send_message_to_model = MagicMock(return_value=["summarized"])

        result = list(chatbot.dispatch_message(messages))

        mock_get.assert_called_once_with("http://example.com")
        assert "Example site" in messages[-1]["content"]
        chatbot.send_message_to_model.assert_called_once()
        _, kwargs = chatbot.send_message_to_model.call_args
        assert kwargs.get("stream") is True
        assert kwargs.get("replace_context") is True
        assert result == ["summarized"]
