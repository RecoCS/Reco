using System;
using System.Collections.Generic;
using System.Text;
using System.Globalization;
using Row=System.Collections.Generic.Dictionary<string,object>;

partial class Host {
    internal sealed class CapturePresentation {
        readonly Row options;
        internal readonly string RadioFile="reco-radio-"+Guid.NewGuid().ToString("N")+".cfg";
        internal readonly byte[] Radio;
        internal CapturePresentation(Row data){
            RecordingSettings.ValidatePresentation(data);
            options=data;
            var names=new List<string>();
            if(!(bool)data["radioGrenade"])Expand(names,Grenades);
            if(!(bool)data["radioBomb"]){
                Expand(names,Bombs);
                names.AddRange(new[]{"Event.BombDefused","Event.BombDefused_Legacy1","Event.BombDefused_Legacy2",
                    "Event.BombDefused_Legacy3","Event.BombPlanted","Announcer.BombDefused.CS2_Classic","Announcer.BombPlanted.CS2_Classic"});
            }
            if(!(bool)data["radioWin"])names.AddRange(new[]{"Event.CTWin","Event.TERWin",
                "Announcer.CTWin.CS2_Classic","Announcer.TWin.CS2_Classic"});
            if(names.Count!=0){
                var cfg=new StringBuilder("mirv_cvar_unhide_all\n");
                foreach(string name in names)cfg.Append("snd_remove_soundevent ").Append(name).Append('\n');
                Radio=Encoding.ASCII.GetBytes(cfg.ToString());
            }
        }
        // Run after playdemo has loaded the sound bank.
        internal void Setup(Action<int,string> add,int tick){
            if(Radio!=null)add(tick,"exec "+RadioFile);
            add(tick,"mirv_endofmatch "+((bool)options["hudEnd"]?1:0));
        }
        // Apply to each POV and after observer changes. Flight has no player overlays.
        internal static void Observer(Action<int,string> add,int tick,bool xray,CapturePresentation layout){
            string seconds=layout==null?"0":Convert.ToDecimal(Value(layout.options,"grenadeTrail")??0)
                .ToString("0.#",CultureInfo.InvariantCulture);
            add(tick,"spec_show_xray "+(xray?1:0));
            add(tick,"cl_drawhud_force_teamid_overhead "+(xray?0:-1));
            add(tick,"sv_grenade_trajectory_time_spectator "+seconds);
            add(tick,"sv_grenade_trajectory_prac_trailtime 0");
            add(tick,"sv_grenade_trajectory_prac_pipreview 0");
        }
        internal void Apply(Action<int,string> add,int tick,string pov){
            var gains=Value(options,"musicVolumes") as Row;
            if(gains!=null)foreach(var entry in gains)
                add(tick,entry.Key+" "+Convert.ToDecimal(entry.Value).ToString("0.######",CultureInfo.InvariantCulture));
            add(tick,"cl_drawhud 1");
            Action<string,bool> show=(id,on)=>add(tick,"mirv_panorama panelStyle panelId="+id+" opacity="+(on?1:0));
            string radar=(string)options["hudRadar"],score=(string)options["hudScore"],center=(string)options["hudCenter"];
            bool minimal=radar=="off"&&score=="off"&&center=="off"&&!(bool)options["hudChat"]&&
                !(bool)options["hudWeapons"]&&!(bool)options["hudScoreboard"]&&!(bool)options["hudEnd"]&&!(bool)options["hudMvp"];
            add(tick,"cl_draw_only_deathnotices "+(minimal?1:0));
            add(tick,"cl_drawhud_force_deathnotices "+((bool)options["hudFeed"]?0:-1));
            add(tick,"cl_drawhud_force_radar "+(radar=="off"?"-1":"1"));
            add(tick,"cl_radar_square_always "+(radar=="square"?1:0));
            add(tick,"cl_radar_square_when_spectating "+(radar=="square"?1:0));
            add(tick,"cl_radar_square_with_scoreboard 0");
            add(tick,"cl_teamcounter_playercount_instead_of_avatars "+(score=="numbers"?1:0));
            show("HudRadar",radar!="off");
            show("HudTeamCounter",score!="off");
            show("HudChat",(bool)options["hudChat"]);
            show("HudDeathNotice",(bool)options["hudFeed"]);
            show("HudWeaponSelection",(bool)options["hudWeapons"]);
            show("Scoreboard",(bool)options["hudScoreboard"]);
            show("EndOfMatch",(bool)options["hudEnd"]);
            show("HudWinPanel",(bool)options["hudMvp"]);
            show("jsHudHealthArmorAmmoMore",center=="demo"||center=="pov"&&pov!="spectator");
            foreach(var id in new[]{"HudMoney","HudGameIcons","HudAlerts"})show(id,false);
            add(tick,"mirv_panorama panelStyle panelClassName=CSGOHudHintText opacity=0");
            if(center=="pov"&&pov=="native")DirectCapture.ApplyPovHud(add,tick);
        }

        // CS2 1.41.6.7 agent sound events. Suffixes enumerate actual numbered
        // variants (some skip numbers). Wildcards are unsupported.
        static void Expand(List<string> names,string[] agents){
            foreach(string agent in agents)foreach(string entry in agent.Split(' ')){
                string[] pair=entry.Split(':');
                foreach(string index in pair[1].Split(','))names.Add(pair[0]+index);
            }
        }
        static readonly string[] Grenades={
            "balkan.t_decoy:01,02,03 balkan.t_flashbang:01,02,03 balkan.t_grenade:01,02,04 balkan.t_molotov:01,02,04 balkan.t_smoke:01,02,03",
            "balkan_epic.throwing_decoy_:01,02,03,04 balkan_epic.throwing_flashbang_:01,02,03 balkan_epic.throwing_grenade_:01,02,03,04 balkan_epic.throwing_molotov_:01,02,03,04,05 balkan_epic.throwing_smoke_:01,02,03",
            "fbihrt.ct_decoy:01,02,03 fbihrt.ct_flashbang:01,02,03 fbihrt.ct_grenade:01,02,03 fbihrt.ct_molotov:02,03,04 fbihrt.ct_smoke:01,02,04",
            "fbihrt_epic.throwing_decoy_:01,02,03 fbihrt_epic.throwing_flashbang_:01,02,03,04,05,06 fbihrt_epic.throwing_grenade_:01,02,03,04,05,06,07 fbihrt_epic.throwing_molotov_:01,02,03,04 fbihrt_epic.throwing_smoke_:01,02,03,04,05,06",
            "gendarmerie_fem.ff1_throwing_decoy_:01,02,03 gendarmerie_fem.ff1_throwing_flashbang_:01,02,03 gendarmerie_fem.ff1_throwing_grenade_:01,02,03 gendarmerie_fem.ff1_throwing_molotov_:01,02,03 gendarmerie_fem.ff1_throwing_smoke_:01,02,03",
            "gendarmerie_fem_epic.ff2_throwing_decoy_:01,02,03 gendarmerie_fem_epic.ff2_throwing_flashbang_:01,02,03 gendarmerie_fem_epic.ff2_throwing_grenade_:01,02,03 gendarmerie_fem_epic.ff2_throwing_molotov_:01,02,03 gendarmerie_fem_epic.ff2_throwing_smoke_:01,02,03",
            "gendarmerie_male.fm1_throwing_decoy_:01,02,03 gendarmerie_male.fm1_throwing_flashbang_:01,02,03 gendarmerie_male.fm1_throwing_grenade_:01,02,03 gendarmerie_male.fm1_throwing_molotov_:01,02,03 gendarmerie_male.fm1_throwing_smoke_:01,02,03",
            "gsg9.ct_decoy:01,02,03 gsg9.ct_flashbang:01,02,03 gsg9.ct_grenade:01,02,03,06 gsg9.ct_molotov:01,02,03 gsg9.ct_smoke:01,02,03",
            "jungle_fem.aff1_throwing_decoy_:01,02,03 jungle_fem.aff1_throwing_flashbang_:01,02,03 jungle_fem.aff1_throwing_grenade_:01,02,03 jungle_fem.aff1_throwing_molotov_:01,02,03 jungle_fem.aff1_throwing_smoke_:01,02,03",
            "jungle_fem_epic.aff1_throwing_decoy_:01,02,03 jungle_fem_epic.aff1_throwing_flashbang_:01,02,03 jungle_fem_epic.aff1_throwing_grenade_:01,02,03 jungle_fem_epic.aff1_throwing_molotov_:01,02,03 jungle_fem_epic.aff1_throwing_smoke_:01,02,03",
            "jungle_male.afm1_throwing_decoy_:01,02,03 jungle_male.afm1_throwing_flashbang_:01,02,03 jungle_male.afm1_throwing_grenade_:01,02,03 jungle_male.afm1_throwing_molotov_:01,02,03 jungle_male.afm1_throwing_smoke_:01,02,03",
            "jungle_male_epic.afm2_throwing_decoy_:01,02,03 jungle_male_epic.afm2_throwing_flashbang_:01,02,03 jungle_male_epic.afm2_throwing_grenade_:01,02,03 jungle_male_epic.afm2_throwing_molotov_:01,02,03 jungle_male_epic.afm2_throwing_smoke_:01,02,03",
            "leet.t_decoy:01,02,03 leet.t_flashbang:01,03,04 leet.t_grenade:01,02,03,05 leet.t_molotov:01,02,04,05 leet.t_smoke:01,02,03",
            "leet_epic.throwing_decoy_:01,02,03 leet_epic.throwing_flashbang_:01,02,03 leet_epic.throwing_grenade_:01,02,03 leet_epic.throwing_molotov_:01,02,03,04 leet_epic.throwing_smoke_:01,02,03,04,05,06",
            "phoenix.t_decoy:01,02,03 phoenix.t_flashbang:01,02,03 phoenix.t_grenade:02,04,05 phoenix.t_molotov:01,02,03,04,05,07 phoenix.t_smoke:01,02,03",
            "professional.t_decoy:01,02,03 professional.t_flashbang:01,03,04 professional.t_grenade:01,02,05,06 professional.t_molotov:01,03,04,08,11 professional.t_smoke:01,03,04,05",
            "professional_epic.throwing_decoy_:01,02,03 professional_epic.throwing_flashbang_:01,02,03 professional_epic.throwing_grenade_:01,02,03 professional_epic.throwing_molotov_:01,02,03,04 professional_epic.throwing_smoke_:01,02,03",
            "professional_fem.throwing_decoy_:01,02,03 professional_fem.throwing_flashbang_:01,02,03,04 professional_fem.throwing_grenade_:01,02,03 professional_fem.throwing_molotov_:01,02,03,04 professional_fem.throwing_smoke_:01,02,03,04",
            "sas.ct_decoy:01,02,03 sas.ct_flashbang:01,02,03 sas.ct_grenade:01,03,04,05 sas.ct_molotov:01,02,03,04 sas.ct_smoke:01,02,03",
            "seal.ct_decoy:01,02,03 seal.ct_flashbang:01,02,03 seal.ct_grenade:01,02,03,04 seal.ct_molotov:01,02,03 seal.ct_smoke:01,02,03",
            "seal_diver_01.am1_throwing_decoy_:01,02,03 seal_diver_01.am1_throwing_flashbang_:01,02,03 seal_diver_01.am1_throwing_grenade_:01,02,03 seal_diver_01.am1_throwing_molotov_:01,02,03 seal_diver_01.am1_throwing_smoke_:01,02,03",
            "seal_diver_02.am1_throwing_decoy_:01,02,03 seal_diver_02.am1_throwing_flashbang_:01,02,03 seal_diver_02.am1_throwing_grenade_:01,02,03 seal_diver_02.am1_throwing_molotov_:01,02,03 seal_diver_02.am1_throwing_smoke_:01,02,03",
            "seal_diver_03.am3_throwing_decoy_:01,02,03 seal_diver_03.am3_throwing_flashbang_:01,02,03 seal_diver_03.am3_throwing_grenade_:01,02,03 seal_diver_03.am3_throwing_molotov_:01,02,03 seal_diver_03.am3_throwing_smoke_:01,02,03",
            "seal_epic.throwing_decoy_:01,02,03 seal_epic.throwing_flashbang_:01,02,03,04 seal_epic.throwing_grenade_:01,02,03 seal_epic.throwing_molotov_:01,02,03 seal_epic.throwing_smoke_:01,02,03,04,05,06",
            "seal_fem.af1_throwing_decoy_:01,02,03 seal_fem.af1_throwing_flashbang_:01,02,03 seal_fem.af1_throwing_grenade_:01,02,03 seal_fem.af1_throwing_molotov_:01,02,03 seal_fem.af1_throwing_smoke_:01,02,03",
            "swat.ct_decoy:01,02,03 swat.ct_flashbang:01,02,03 swat.ct_grenade:01,04,05,06 swat.ct_molotov:01,02,03,04 swat.ct_smoke:01,02,03",
            "swat_epic.throwing_decoy_:01,02,03 swat_epic.throwing_flashbang_:01,02,03,04 swat_epic.throwing_grenade_:01,02,03,04 swat_epic.throwing_molotov_:01,02,03,04 swat_epic.throwing_smoke_:01,02,03,04",
            "swat_fem.throwing_decoy_:01,02,03 swat_fem.throwing_flashbang_:01,02,03 swat_fem.throwing_grenade_:01,02,03 swat_fem.throwing_molotov_:01,02,03 swat_fem.throwing_smoke_:01,02,03",
        };
        static readonly string[] Bombs={
            "balkan.plantingbomb:01,02,04",
            "balkan_epic.planting_a_:01,02,03 balkan_epic.planting_b_:01,02,03",
            "fbihrt_epic.defusing_:01,02,03,04,05,06 fbihrt_epic.planting_a_:01,02,03 fbihrt_epic.planting_b_:01,02,03",
            "gendarmerie_fem.ff1_defusing_:01,02,03,04",
            "gendarmerie_fem_epic.ff2_defusing_:01,02,03,04",
            "gendarmerie_male.fm1_defusing_:01,02,03,04",
            "gsg9.defusingbomb:01,02,03,04",
            "leet.PlantingBomb:01,02",
            "leet_epic.defusing_:01,02,03,04,05 leet_epic.planting_a_:01,02,03 leet_epic.planting_b_:01,02,03",
            "phoenix.plantingbomb:01,02,03,04",
            "sas.defusingbomb:01,02,03,04",
            "seal.defusingbomb:01,02,03,04,05",
            "seal_diver_01.am1_defusing_:01,02,03,04",
            "seal_diver_02.am1_defusing_:01,02,03",
            "seal_diver_03.am3_defusing_:01,02,03,04",
            "seal_epic.defusing_:01,02,03,04,05,06,07,08",
            "seal_fem.af1_defusing_:01,02,03,04",
            "swat_epic.defusing_:01,02,03,04,05",
            "swat_fem.defusing_:01,02,03,04,05,06",
        };
    }
}
