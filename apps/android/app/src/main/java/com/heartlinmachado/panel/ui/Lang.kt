package com.heartlinmachado.panel.ui

import androidx.annotation.StringRes
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalResources
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.isTraversalGroup
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.intl.LocaleList
import androidx.compose.ui.unit.dp
import com.heartlinmachado.panel.R
import com.heartlinmachado.panel.core.LANGS
import com.heartlinmachado.panel.core.LANG_INFO
import com.heartlinmachado.panel.core.say
import com.heartlinmachado.panel.core.template

/**
 * Answer words in the answer language. English is strings.xml exactly ([english], placeholders
 * filled); another language is its template in answers.json under [key] (the strings.xml name, or
 * the web key for a few). A key no language table has stays English.
 */
fun answerText(lang: String, english: String, key: String, vararg p: Pair<String, Any?>): String {
    if (lang == "en" || (template(lang, key) == null && template("en", key) == null)) return english.fill(*p)
    return say(lang, key, mapOf(*p))
}

/** A strings.xml string in the answer language; its answers.json key is the resource name. */
@Composable
fun tl(lang: String, @StringRes id: Int, vararg p: Pair<String, Any?>): String {
    val english = stringResource(id)
    if (lang == "en") return english.fill(*p)
    return answerText(lang, english, LocalResources.current.getResourceEntryName(id), *p)
}

/** As [tl], with the answers.json [key] named (where it differs from the resource name). */
@Composable
fun tlk(lang: String, @StringRes id: Int, key: String, vararg p: Pair<String, Any?>): String =
    answerText(lang, stringResource(id), key, *p)

/** The appliance's word for a sentence ("dryer"), or null for "appliance" (as [cantLine]). */
fun applianceWordOf(name: String): String? = cantLine(name, "x").appliance

/**
 * The answer language: "English", a one-tap chip for the panel's own language ("Nederlands" on a
 * Dutch panel), the current choice, and "More languages" for all eight. Each language is named in
 * itself; the labels around them stay English.
 */
@Composable
fun LangBar(lang: String, panelLang: String?, onChange: (String) -> Unit) {
    var more by remember { mutableStateOf(false) }
    val quick = linkedSetOf("en").apply { panelLang?.let(::add); add(lang) }
    val label = str(R.string.lang_label)
    val moreLabel = str(R.string.lang_more)
    val on = str(R.string.guided_on)
    val off = str(R.string.guided_off)

    @Composable
    fun chip(l: String, tag: String) {
        val info = LANG_INFO.getValue(l)
        val selected = l == lang
        FilterChip(
            selected = selected,
            onClick = { onChange(l); more = false },
            label = {
                Text(info.native, style = MaterialTheme.typography.labelLarge.copy(localeList = LocaleList(info.speech)))
            },
            modifier = Modifier.heightIn(min = 48.dp).semantics { contentDescription = info.native }.testTag(tag),
        )
    }
    Column(
        Modifier.semantics { isTraversalGroup = true; contentDescription = label }.testTag("langBar"),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            for (l in quick) chip(l, "lang_$l")
            FilterChip(
                selected = more,
                onClick = { more = !more },
                label = { Text(moreLabel, style = MaterialTheme.typography.labelLarge) },
                modifier = Modifier.heightIn(min = 48.dp).semantics { stateDescription = if (more) on else off }.testTag("langMore"),
            )
        }
        if (more) {
            Text(str(R.string.lang_pick), style = MaterialTheme.typography.bodyLarge, color = panelColors.muted)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.testTag("langList")) {
                for (l in LANGS) chip(l, "langPick_$l")
            }
        }
    }
}

/** Under the language bar: "Show button meanings in …" (one tap downloads), downloading, or failed. */
@Composable
fun MeaningsNote(lang: String, state: TrState, onGet: () -> Unit) {
    val native = LANG_INFO[lang]?.native ?: return
    when (state) {
        TrState.DOWNLOADABLE, TrState.GETTING ->
            TextButton(onClick = onGet, enabled = state != TrState.GETTING, modifier = Modifier.heightIn(min = 48.dp).testTag("translateGet")) {
                Text(
                    if (state == TrState.GETTING) tlk(lang, R.string.translate_getting, "translate.getting")
                    else tlk(lang, R.string.translate_get, "translate.get", "language" to native),
                )
            }
        TrState.FAILED ->
            Text(tlk(lang, R.string.translate_failed, "translate.failed"), color = panelColors.muted, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
        TrState.OK, TrState.NONE -> Unit
    }
}

/** "There's no offline Nederlands voice on this phone." */
@Composable
fun NoVoiceNote(lang: String) {
    val native = LANG_INFO[lang]?.native ?: return
    Text(tlk(lang, R.string.read_noVoice, "read.noVoice", "language" to native), color = panelColors.muted, modifier = Modifier.testTag("noVoice"))
}
