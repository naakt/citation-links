"""Regression tests for bounded screenshot retries, without a browser dependency."""
from pathlib import Path
import sys
import unittest
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from record_walkthrough import CAPTURE_ATTEMPTS, CAPTURE_TIMEOUT_MS, retry_detached_capture, wait_for_citation_render


class BrowserError(Exception):
    pass


class WalkthroughCaptureTests(unittest.TestCase):
    def test_wait_uses_dom_locator_and_validates_the_committed_snapshot(self):
        page = Mock()
        page.evaluate.return_value = {"active": True, "query": "paper", "busy": "false", "revision": 8}
        wait_for_citation_render(page, 7, "paper")
        selector = page.locator.call_args.args[0]
        self.assertIn("[aria-busy='false']", selector)
        self.assertIn(":not([data-render-revision='7'])", selector)
        page.locator.return_value.wait_for.assert_called_once_with(state="visible", timeout=CAPTURE_TIMEOUT_MS)
        page.wait_for_function.assert_not_called()
        for change in [{"active": False}, {"query": "other"}, {"busy": "true"}, {"revision": 7}, {"revision": 1}]:
            with self.subTest(change=change):
                page.evaluate.return_value = {"active": True, "query": "paper", "busy": "false", "revision": 8, **change}
                with self.assertRaises(RuntimeError):
                    wait_for_citation_render(page, 7, "paper")

    @patch("builtins.print")
    def test_detachment_retries_with_a_fresh_operation(self, log):
        operation = Mock(side_effect=[
            BrowserError("Locator.scroll_into_view_if_needed: Element is not attached to the DOM"),
            BrowserError("Locator.scroll_into_view_if_needed: Element was detached from the DOM"),
            (10, 20, 30, 40),
        ])
        self.assertEqual(retry_detached_capture(operation, BrowserError), (10, 20, 30, 40))
        self.assertEqual(operation.call_count, 3)
        self.assertEqual(log.call_count, 2)

    @patch("builtins.print")
    def test_repeated_detachment_fails_at_the_bound(self, log):
        error = BrowserError("Element is not attached to the DOM")
        operation = Mock(side_effect=error)
        with self.assertRaises(BrowserError) as caught:
            retry_detached_capture(operation, BrowserError)
        self.assertIs(caught.exception, error)
        self.assertEqual(operation.call_count, CAPTURE_ATTEMPTS)
        self.assertEqual(log.call_count, CAPTURE_ATTEMPTS - 1)

    def test_success_and_unrelated_failures_are_not_retried(self):
        operation = Mock(return_value=None)
        self.assertIsNone(retry_detached_capture(operation, BrowserError))
        operation.assert_called_once_with()
        for error in [
            BrowserError("Timeout 10000ms exceeded\nCall log: Element was detached from the DOM"),
            BrowserError("Target page has been closed"),
            BrowserError("strict mode violation: multiple controls"),
            AssertionError("Invalid control geometry"),
        ]:
            with self.subTest(error=error):
                operation = Mock(side_effect=error)
                with self.assertRaises(type(error)) as caught:
                    retry_detached_capture(operation, BrowserError)
                self.assertIs(caught.exception, error)
                operation.assert_called_once_with()


if __name__ == "__main__":
    unittest.main()
