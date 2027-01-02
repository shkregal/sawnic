package space.sawn.sawnic;

import android.graphics.Matrix;
import android.net.Uri;
import android.os.Bundle;
import android.os.LocaleList;
import android.view.ViewStructure;
import android.view.autofill.AutofillId;
import android.view.autofill.AutofillValue;

// WebView reports the bundled page's synthetic origin as a website. Omit
// that origin so autofill services can match the Android package instead.
// Chromium can report the domain on the form, on its fields, or on both.
final class AppAutofillStructure extends ViewStructure {
    private final ViewStructure target;
    private final String localHost;

    AppAutofillStructure(ViewStructure target, String localHost) {
        this.target = target;
        this.localHost = localHost;
    }

    @Override public void setWebDomain(String domain) {
        if (domain == null || localHost.equalsIgnoreCase(domain)) return;
        Uri uri = Uri.parse(domain);
        if ("https".equals(uri.getScheme()) && localHost.equalsIgnoreCase(uri.getHost())) return;
        target.setWebDomain(domain);
    }

    @Override public ViewStructure newChild(int index) {
        return new AppAutofillStructure(target.newChild(index), localHost);
    }
    @Override public ViewStructure asyncNewChild(int index) {
        return new AppAutofillStructure(target.asyncNewChild(index), localHost);
    }

    // Forward field IDs, hints, values and geometry without inspecting them.
    @Override public void setId(int id, String pkg, String type, String entry) {
        target.setId(id, pkg, type, entry);
    }
    @Override public void setDimens(int left, int top, int scrollX, int scrollY, int width, int height) {
        target.setDimens(left, top, scrollX, scrollY, width, height);
    }
    @Override public void setTransformation(Matrix value) { target.setTransformation(value); }
    @Override public void setElevation(float value) { target.setElevation(value); }
    @Override public void setAlpha(float value) { target.setAlpha(value); }
    @Override public void setVisibility(int value) { target.setVisibility(value); }
    @Override public void setEnabled(boolean value) { target.setEnabled(value); }
    @Override public void setClickable(boolean value) { target.setClickable(value); }
    @Override public void setLongClickable(boolean value) { target.setLongClickable(value); }
    @Override public void setContextClickable(boolean value) { target.setContextClickable(value); }
    @Override public void setFocusable(boolean value) { target.setFocusable(value); }
    @Override public void setFocused(boolean value) { target.setFocused(value); }
    @Override public void setAccessibilityFocused(boolean value) { target.setAccessibilityFocused(value); }
    @Override public void setCheckable(boolean value) { target.setCheckable(value); }
    @Override public void setChecked(boolean value) { target.setChecked(value); }
    @Override public void setSelected(boolean value) { target.setSelected(value); }
    @Override public void setActivated(boolean value) { target.setActivated(value); }
    @Override public void setOpaque(boolean value) { target.setOpaque(value); }
    @Override public void setClassName(String value) { target.setClassName(value); }
    @Override public void setContentDescription(CharSequence value) { target.setContentDescription(value); }
    @Override public void setText(CharSequence text) { target.setText(text); }
    @Override public void setText(CharSequence text, int start, int end) { target.setText(text, start, end); }
    @Override public void setTextStyle(float size, int fg, int bg, int style) {
        target.setTextStyle(size, fg, bg, style);
    }
    @Override public void setTextLines(int[] offsets, int[] baselines) {
        target.setTextLines(offsets, baselines);
    }
    @Override public void setTextIdEntry(String value) { target.setTextIdEntry(value); }
    @Override public void setHint(CharSequence value) { target.setHint(value); }
    @Override public void setHintIdEntry(String value) { target.setHintIdEntry(value); }
    @Override public CharSequence getText() { return target.getText(); }
    @Override public int getTextSelectionStart() { return target.getTextSelectionStart(); }
    @Override public int getTextSelectionEnd() { return target.getTextSelectionEnd(); }
    @Override public CharSequence getHint() { return target.getHint(); }
    @Override public Bundle getExtras() { return target.getExtras(); }
    @Override public boolean hasExtras() { return target.hasExtras(); }
    @Override public void setChildCount(int value) { target.setChildCount(value); }
    @Override public int addChildCount(int value) { return target.addChildCount(value); }
    @Override public int getChildCount() { return target.getChildCount(); }
    @Override public AutofillId getAutofillId() { return target.getAutofillId(); }
    @Override public void setAutofillId(AutofillId id) { target.setAutofillId(id); }
    @Override public void setAutofillId(AutofillId id, int virtualId) { target.setAutofillId(id, virtualId); }
    @Override public void setAutofillType(int value) { target.setAutofillType(value); }
    @Override public void setAutofillHints(String[] value) { target.setAutofillHints(value); }
    @Override public void setAutofillValue(AutofillValue value) { target.setAutofillValue(value); }
    @Override public void setAutofillOptions(CharSequence[] value) { target.setAutofillOptions(value); }
    @Override public void setImportantForAutofill(int value) { target.setImportantForAutofill(value); }
    @Override public void setReceiveContentMimeTypes(String[] value) {
        target.setReceiveContentMimeTypes(value);
    }
    @Override public void setInputType(int value) { target.setInputType(value); }
    @Override public void setDataIsSensitive(boolean value) { target.setDataIsSensitive(value); }
    @Override public void setMinTextEms(int value) { target.setMinTextEms(value); }
    @Override public void setMaxTextEms(int value) { target.setMaxTextEms(value); }
    @Override public void setMaxTextLength(int value) { target.setMaxTextLength(value); }
    @Override public void asyncCommit() { target.asyncCommit(); }
    @Override public void setLocaleList(LocaleList value) { target.setLocaleList(value); }
    @Override public HtmlInfo.Builder newHtmlInfoBuilder(String tag) { return target.newHtmlInfoBuilder(tag); }
    @Override public void setHtmlInfo(HtmlInfo value) { target.setHtmlInfo(value); }
}
