package com.heartlinmachado.panel.data

import android.content.Context
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import kotlinx.coroutines.flow.Flow

/**
 * A saved panel, on this device only (no sync, no sign-in). The map, tasks and corrections are
 * panel-core JSON; the photo is a JPEG file in app storage (too big for a database row).
 */
@Entity(tableName = "panels")
data class PanelEntity(
    @PrimaryKey val id: String,
    val name: String,
    val mapJson: String,
    val photoPath: String,
    val photoType: String,
    val tasksJson: String,
    /** "writing" | "ready" | "failed" */
    val recipes: String,
    val correctionsJson: String?,
    val createdAt: Long,
    val updatedAt: Long,
    /** Shown under the name ("Simulated foreign-language panel (labels added digitally)"). */
    val note: String? = null,
    /** The last goal asked on this phone, for "Ask again" on Home. Never leaves the phone. */
    val lastGoal: String? = null,
)

@Dao
interface PanelDao {
    @Query("SELECT * FROM panels ORDER BY updatedAt DESC") fun all(): Flow<List<PanelEntity>>

    @Query("SELECT * FROM panels WHERE id = :id") suspend fun get(id: String): PanelEntity?

    @Query("SELECT * FROM panels") suspend fun allOnce(): List<PanelEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE) suspend fun put(p: PanelEntity)

    @Query("DELETE FROM panels WHERE id = :id") suspend fun delete(id: String)
}

/** v2 adds the panel note; existing panels keep everything and get no note. */
val MIGRATION_1_2 = object : androidx.room.migration.Migration(1, 2) {
    override fun migrate(db: androidx.sqlite.db.SupportSQLiteDatabase) {
        db.execSQL("ALTER TABLE panels ADD COLUMN note TEXT")
    }
}

/** v3 adds the last goal asked ("Ask again"); existing panels keep everything and have none. */
val MIGRATION_2_3 = object : androidx.room.migration.Migration(2, 3) {
    override fun migrate(db: androidx.sqlite.db.SupportSQLiteDatabase) {
        db.execSQL("ALTER TABLE panels ADD COLUMN lastGoal TEXT")
    }
}

@Database(entities = [PanelEntity::class], version = 3, exportSchema = false)
abstract class PanelDb : RoomDatabase() {
    abstract fun panels(): PanelDao

    companion object {
        @Volatile private var db: PanelDb? = null

        fun get(context: Context): PanelDb =
            db ?: synchronized(this) {
                db ?: Room.databaseBuilder(context.applicationContext, PanelDb::class.java, "panels.db").addMigrations(MIGRATION_1_2, MIGRATION_2_3).build().also { db = it }
            }
    }
}
