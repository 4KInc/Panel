package com.heartlinmachado.panel

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch

/** 6a: a placeholder screen with the compatibility spike. Real screens come in 6c/6d. */
class MainActivity : ComponentActivity() {
    private val lines = mutableStateListOf<String>()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val auto = intent.getStringExtra("run") == "spike"
        setContent {
            MaterialTheme {
                Surface(Modifier.fillMaxSize()) {
                    val scope = rememberCoroutineScope()
                    Column(Modifier.padding(16.dp).verticalScroll(rememberScrollState())) {
                        Text("Panel", fontSize = 32.sp)
                        Text("Point, ask, press.", fontSize = 20.sp)
                        Button(onClick = { scope.launch { runSpike { lines.add(it) } } }) {
                            Text("Run on-device check", fontSize = 20.sp)
                        }
                        lines.forEach { Text(it, fontSize = 18.sp) }
                    }
                    if (auto) androidx.compose.runtime.LaunchedEffect(Unit) { runSpike { lines.add(it) } }
                }
            }
        }
    }
}
