package no.cogito.inhabitant;

import org.bukkit.entity.Creeper;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;
import org.bukkit.event.entity.EntityExplodeEvent;
import org.bukkit.plugin.java.JavaPlugin;

/**
 * The world rules the game rules cannot express. Creepers still explode and still hurt whoever stands close, but
 * they break no blocks: one creeper must not ruin a week of building (docs/PLAN.md, "World rules"). Mob griefing
 * stays on for everything else, so sheep regrow their wool by eating grass.
 */
public final class WorldRules extends JavaPlugin implements Listener {
    @Override
    public void onEnable() {
        getServer().getPluginManager().registerEvents(this, this);
        getLogger().info("Creeper explosions break no blocks.");
    }

    @EventHandler(priority = EventPriority.HIGHEST, ignoreCancelled = true)
    public void onExplode(EntityExplodeEvent event) {
        if (event.getEntity() instanceof Creeper) event.blockList().clear();
    }
}
